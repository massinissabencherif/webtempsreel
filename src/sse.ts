import type { Response } from "express";
import type { Order, Product } from "./types";

type OrderEvent = "order-created" | "order-status" | "order-cancelled";

type SseEvent = { id: number; message: string; orderId?: number };

type Client = { res: Response; orderId?: number };

const clients = new Set<Client>();
const history: SseEvent[] = [];
// ids croissants même après un redémarrage du serveur
let lastId = Date.now();

function record(event: string, data: Order | Product, orderId?: number): SseEvent {
  const id = ++lastId;
  const entry = { id, orderId, message: `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n` };
  history.push(entry);
  if (history.length > 1000) history.shift();
  return entry;
}

export function isDone(order: Order): boolean {
  return order.status === "delivered" || order.status === "cancelled";
}

// événements de la commande manqués depuis Last-Event-ID
export function missedEvents(orderId: number, lastEventId: number): string[] {
  if (!Number.isInteger(lastEventId)) return [];
  return history.filter((e) => e.orderId === orderId && e.id > lastEventId).map((e) => e.message);
}

export function openStream(res: Response, orderId?: number, missed: string[] = []): void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("retry: 5000\n\n");
  for (const message of missed) res.write(message);

  const client: Client = { res, orderId };
  clients.add(client);
  // garde la connexion active derrière un proxy qui coupe après 30 s
  const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
  res.on("close", () => {
    clearInterval(ping);
    clients.delete(client);
  });
}

export function sendOrder(event: OrderEvent, order: Order): void {
  const { message } = record(event, order, order.id);
  for (const client of clients) {
    if (client.orderId === undefined) client.res.write(message);
    if (client.orderId === order.id) {
      client.res.write(message);
      if (isDone(order)) client.res.end();
    }
  }
}

export function sendStock(product: Product): void {
  const { message } = record("stock-updated", product);
  for (const client of clients) {
    if (client.orderId === undefined) client.res.write(message);
  }
}
