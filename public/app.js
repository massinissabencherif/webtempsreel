const labels = { preparing: "En préparation", shipped: "Expédiée", delivered: "Livrée", cancelled: "Annulée" };
const users = new Map();
const products = new Map();
const orders = new Map();

function renderProducts() {
  document.querySelector("#products").innerHTML = [...products.values()]
    .map((p) => `<tr><td>${p.name}</td><td>${p.stock}</td></tr>`).join("");
}

function actions(o) {
  const buttons = [];
  if (o.status === "preparing") buttons.push(`<button data-id="${o.id}" data-status="shipped">Expédier</button>`);
  if (o.status === "shipped") buttons.push(`<button data-id="${o.id}" data-status="delivered">Livrer</button>`);
  if (o.status === "preparing") buttons.push(`<button data-id="${o.id}" data-status="cancelled">Annuler</button>`);
  buttons.push(`<a href="/suivi.html?id=${o.id}" target="_blank">Suivre</a>`);
  return buttons.join(" ");
}

function renderOrders() {
  document.querySelector("#orders").innerHTML = [...orders.values()].reverse()
    .map((o) => `<tr>
      <td>${o.id}</td>
      <td>${users.get(o.userId)?.name ?? o.userId}</td>
      <td>${products.get(o.productId)?.name ?? o.productId}</td>
      <td>${o.quantity}</td>
      <td><span class="status ${o.status}">${labels[o.status]}</span></td>
      <td>${actions(o)}</td>
    </tr>`).join("");
}

async function load() {
  const [u, p, o] = await Promise.all(["/api/users", "/api/products", "/api/orders"].map((url) => fetch(url).then((r) => r.json())));
  u.forEach((x) => users.set(x.id, x));
  p.forEach((x) => products.set(x.id, x));
  o.forEach((x) => orders.set(x.id, x));
  document.querySelector("#user").innerHTML = u.map((x) => `<option value="${x.id}">${x.name}</option>`).join("");
  document.querySelector("#product").innerHTML = p.map((x) => `<option value="${x.id}">${x.name}</option>`).join("");
  renderProducts();
  renderOrders();
}

document.querySelector("#order-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userId: Number(document.querySelector("#user").value),
      productId: Number(document.querySelector("#product").value),
      quantity: Number(document.querySelector("#quantity").value),
    }),
  });
  document.querySelector("#error").textContent = res.ok ? "" : (await res.json()).error;
});

document.querySelector("#orders").addEventListener("click", async (e) => {
  const { id, status } = e.target.dataset;
  if (!id) return;
  const res = await fetch(`/api/orders/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  document.querySelector("#error").textContent = res.ok ? "" : (await res.json()).error;
});

load().then(() => {
  const source = new EventSource("/api/events");
  for (const name of ["order-created", "order-status", "order-cancelled"]) {
    source.addEventListener(name, (e) => {
      const order = JSON.parse(e.data);
      orders.set(order.id, order);
      renderOrders();
    });
  }
  source.addEventListener("stock-updated", (e) => {
    const product = JSON.parse(e.data);
    products.set(product.id, product);
    renderProducts();
  });
});
