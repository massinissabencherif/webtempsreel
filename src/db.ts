import { JsonDB, Config } from "node-json-db";
import type { Order, Product, User } from "./types";

const db = new JsonDB(new Config("data/db", true, true, "/"));

const users: User[] = [
  { id: 1, name: "Ada Lovelace", username: "ada", email: "ada@esgi.fr" },
  { id: 2, name: "Alan Turing", username: "alan", email: "alan@esgi.fr" },
];

const products: Product[] = [
  { id: 1, name: "Clavier mécanique", stock: 10 },
  { id: 2, name: "Souris sans fil", stock: 5 },
  { id: 3, name: "Écran 27 pouces", stock: 3 },
];

export async function initDb(): Promise<void> {
  if (!(await db.exists("/users"))) await db.push("/users", users);
  if (!(await db.exists("/products"))) await db.push("/products", products);
  if (!(await db.exists("/orders"))) await db.push("/orders", []);
}

export const getUsers = () => db.getObject<User[]>("/users");
export const getProducts = () => db.getObject<Product[]>("/products");
export const getOrders = () => db.getObject<Order[]>("/orders");

export async function saveProduct(product: Product): Promise<void> {
  const index = await db.getIndex("/products", product.id);
  await db.push(`/products[${index}]`, product);
}

export async function saveOrder(order: Order): Promise<void> {
  const index = await db.getIndex("/orders", order.id);
  await db.push(index === -1 ? "/orders[]" : `/orders[${index}]`, order);
}
