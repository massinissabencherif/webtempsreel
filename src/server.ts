import express, { NextFunction, Request, Response } from "express";
import { getOrders, getProducts, getUsers, initDb, saveOrder, saveProduct } from "./db";
import { isDone, missedEvents, openStream, sendOrder, sendStock } from "./sse";
import type { Order, Status } from "./types";

const app = express();
app.use(express.json());
app.use(express.static("public"));

const DELIVERY_DELAY = Number(process.env.DELIVERY_DELAY) || 20_000;

const nextStatus: Partial<Record<Status, Status>> = {
  preparing: "shipped",
  shipped: "delivered",
};

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function fail(res: Response, code: number, error: string): void {
  res.status(code).json({ error });
}

let queue: Promise<void> = Promise.resolve();

// les écritures passent une par une pour garder stock et ids cohérents
function serial(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task);
  queue = run.catch(() => undefined);
  return run;
}

async function findOrder(id: string): Promise<Order | undefined> {
  return (await getOrders()).find((order) => order.id === Number(id));
}

async function setStatus(order: Order, status: Status): Promise<void> {
  order.status = status;
  await saveOrder(order);
  sendOrder(status === "cancelled" ? "order-cancelled" : "order-status", order);
  if (status === "shipped") scheduleDelivery(order.id);
}

function scheduleDelivery(id: number): void {
  setTimeout(() => {
    serial(async () => {
      const order = await findOrder(String(id));
      if (order?.status === "shipped") await setStatus(order, "delivered");
    });
  }, DELIVERY_DELAY);
}

app.get("/api/events", (_req, res) => {
  openStream(res);
});

app.get("/api/orders/:id/events", async (req, res) => {
  const order = await findOrder(req.params.id);
  if (!order) return fail(res, 404, "commande introuvable");
  const missed = missedEvents(order.id, Number(req.header("Last-Event-ID")));
  // commande terminée : 204 pour que le navigateur ne se reconnecte plus
  if (isDone(order) && missed.length === 0) {
    res.status(204).end();
    return;
  }
  openStream(res, order.id, missed);
  if (isDone(order)) res.end();
});

app.get("/api/users", async (_req, res) => {
  res.json(await getUsers());
});

app.get("/api/products", async (_req, res) => {
  res.json(await getProducts());
});

app.get("/api/orders", async (_req, res) => {
  res.json(await getOrders());
});

app.get("/api/orders/:id", async (req, res) => {
  const order = await findOrder(req.params.id);
  if (!order) return fail(res, 404, "commande introuvable");
  res.json(order);
});

app.post("/api/orders", (req, res) => serial(async () => {
  const body: Record<string, unknown> = req.body ?? {};
  const { userId, productId, quantity } = body;
  if (!isPositiveInt(userId) || !isPositiveInt(productId) || !isPositiveInt(quantity)) {
    return fail(res, 400, "userId, productId et quantity doivent être des entiers positifs");
  }

  const user = (await getUsers()).find((u) => u.id === userId);
  if (!user) return fail(res, 404, "client introuvable");
  const product = (await getProducts()).find((p) => p.id === productId);
  if (!product) return fail(res, 404, "produit introuvable");
  if (product.stock < quantity) return fail(res, 409, "stock insuffisant");

  product.stock -= quantity;
  await saveProduct(product);

  const orders = await getOrders();
  const order: Order = {
    id: orders.reduce((max, o) => Math.max(max, o.id), 0) + 1,
    userId,
    productId,
    quantity,
    status: "preparing",
    createdAt: new Date().toISOString(),
  };
  await saveOrder(order);
  sendOrder("order-created", order);
  sendStock(product);
  res.status(201).json(order);
}));

app.patch("/api/orders/:id/status", (req, res) => serial(async () => {
  const status: unknown = req.body?.status;
  if (status !== "shipped" && status !== "delivered" && status !== "cancelled") {
    return fail(res, 400, "status doit valoir shipped, delivered ou cancelled");
  }
  const order = await findOrder(req.params.id);
  if (!order) return fail(res, 404, "commande introuvable");

  if (status === "cancelled") {
    if (order.status !== "preparing") return fail(res, 409, "seule une commande en préparation peut être annulée");
    const product = (await getProducts()).find((p) => p.id === order.productId);
    if (product) {
      product.stock += order.quantity;
      await saveProduct(product);
    }
    await setStatus(order, "cancelled");
    if (product) sendStock(product);
    res.json(order);
    return;
  }

  if (nextStatus[order.status] !== status) {
    return fail(res, 409, `transition ${order.status} -> ${status} interdite`);
  }
  await setStatus(order, status);
  res.json(order);
}));

app.use("/api", (_req, res) => fail(res, 404, "route introuvable"));

app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const code = err.status ?? 500;
  fail(res, code, code < 500 ? "requête invalide" : "erreur serveur");
});

const PORT = Number(process.env.PORT) || 3000;
initDb().then(async () => {
  // reprend les livraisons en attente après un redémarrage
  for (const order of await getOrders()) {
    if (order.status === "shipped") scheduleDelivery(order.id);
  }
  app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
});
