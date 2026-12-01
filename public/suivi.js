const labels = { preparing: "En préparation", shipped: "Expédiée", delivered: "Livrée", cancelled: "Annulée" };
const steps = ["preparing", "shipped", "delivered"];
const id = new URLSearchParams(location.search).get("id");
const connection = document.querySelector("#connection");

function render(order) {
  const status = document.querySelector("#status");
  status.textContent = labels[order.status];
  status.className = `status ${order.status}`;
  const reached = steps.indexOf(order.status);
  for (const li of document.querySelectorAll(".steps li")) {
    li.classList.toggle("done", steps.indexOf(li.dataset.step) <= reached);
  }
}

function isDone(order) {
  return order.status === "delivered" || order.status === "cancelled";
}

function listen() {
  // le serveur n'envoie ici que les événements de cette commande
  const source = new EventSource(`/api/orders/${id}/events`);
  source.onopen = () => (connection.textContent = "● en direct");
  source.onerror = () => {
    connection.textContent = source.readyState === EventSource.CLOSED ? "suivi terminé" : "connexion perdue, reconnexion…";
  };
  for (const name of ["order-status", "order-cancelled"]) {
    source.addEventListener(name, (e) => {
      const order = JSON.parse(e.data);
      render(order);
      if (isDone(order)) {
        source.close();
        connection.textContent = "suivi terminé";
      }
    });
  }
}

async function load() {
  document.querySelector("#order-id").textContent = `#${id}`;
  const res = await fetch(`/api/orders/${id}`);
  if (!res.ok) {
    document.querySelector("#details").textContent = "Commande introuvable.";
    return;
  }
  const order = await res.json();
  const products = await fetch("/api/products").then((r) => r.json());
  const product = products.find((p) => p.id === order.productId);
  document.querySelector("#details").textContent = `${order.quantity} × ${product?.name ?? order.productId}, passée le ${new Date(order.createdAt).toLocaleString("fr-FR")}`;
  render(order);
  if (isDone(order)) connection.textContent = "suivi terminé";
  else listen();
}

load();
