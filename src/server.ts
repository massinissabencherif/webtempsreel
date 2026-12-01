import express from "express";
import { getOrders, getProducts, getUsers, initDb } from "./db";

const app = express();
app.use(express.json());
app.use(express.static("public"));

app.get("/api/users", async (_req, res) => {
  res.json(await getUsers());
});

app.get("/api/products", async (_req, res) => {
  res.json(await getProducts());
});

app.get("/api/orders", async (_req, res) => {
  res.json(await getOrders());
});

const PORT = Number(process.env.PORT) || 3000;
initDb().then(() => {
  app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
});
