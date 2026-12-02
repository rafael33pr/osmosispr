"use strict";

const byId = id => document.getElementById(id);
const form = byId("receipt");
const input = name => form.elements.namedItem(name);
const status = byId("form-status");
const result = byId("result");
const download = byId("download");
const shareButton = byId("share");
const shareNote = byId("share-note");
const money = new Intl.NumberFormat("es-PR", { style: "currency", currency: "USD" });
const cents = value => Math.round(Number(value || 0) * 100);
const dollars = value => money.format(value / 100);
let photo = null;
let photoUrl = "";
let photoChoice = 0;
let revision = 0;
let file = null;
let pdfUrl = "";
let receipt = null;

function startReceipt() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Puerto_Rico",
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = ["year", "month", "day"].map(part => today.find(item => item.type === part).value).join("-");
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(3)), n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
  input("issued").value = date;
  input("installed").value = date;
  input("number").value = "WG-" + date.replaceAll("-", "") + "-" + suffix;
  updateTotals();
}

function updateTotals() {
  const total = cents(input("cost").value) + cents(input("tax").value);
  const paid = cents(input("paid").value);
  byId("total").textContent = dollars(total);
  byId("balance").textContent = dollars(total - paid);
  input("paid").setCustomValidity(paid > total ? "El pago no puede superar el total de la cotización." : "");
}

function invalidate() {
  revision++;
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = "";
  file = null;
  receipt = null;
  result.hidden = true;
  byId("preview").replaceChildren();
  download.removeAttribute("href");
}

function releasePhoto() {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = "";
  photo = null;
  byId("photo-image").removeAttribute("src");
  byId("photo-preview").hidden = true;
}

const photoHint = "Elige una foto desde tu teléfono. Se incluye en el PDF.";
function resetPhoto() {
  photoChoice++;
  releasePhoto();
  input("photo").value = "";
  byId("photo-note").textContent = photoHint;
  byId("generate").disabled = false;
}

input("photo").addEventListener("change", async () => {
  const selected = input("photo").files[0];
  const choice = ++photoChoice;
  invalidate();
  releasePhoto();
  if (!selected) {
    resetPhoto();
    return;
  }
  byId("generate").disabled = true;
  byId("photo-note").textContent = "Preparando foto…";
  const originalUrl = URL.createObjectURL(selected);
  try {
    if (selected.size > 25 * 1024 * 1024) throw new Error("size");
    const image = new Image();
    image.src = originalUrl;
    await image.decode();
    const ratio = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await jpeg(canvas);
    if (choice !== photoChoice) return;
    photo = canvas;
    photoUrl = URL.createObjectURL(blob);
    byId("photo-image").src = photoUrl;
    byId("photo-preview").hidden = false;
    byId("photo-note").textContent = "Foto lista para incluir en la cotización.";
  } catch (error) {
    if (choice !== photoChoice) return;
    input("photo").value = "";
    byId("photo-note").textContent = error.message === "size"
      ? "La foto supera 25 MB. Elige una imagen más pequeña."
      : "El navegador no pudo abrir la imagen. Prueba con una foto JPG o PNG.";
  } finally {
    URL.revokeObjectURL(originalUrl);
    if (choice === photoChoice) byId("generate").disabled = false;
  }
});

byId("remove-photo").addEventListener("click", () => {
  resetPhoto();
  invalidate();
  input("photo").focus();
});

form.addEventListener("input", () => {
  input("customer").setCustomValidity("");
  input("service").setCustomValidity("");
  input("number").setCustomValidity("");
  updateTotals();
  invalidate();
  status.textContent = "";
});

byId("clear").addEventListener("click", () => {
  if (!window.confirm("¿Empezar otra cotización? Se borrarán los datos de este formulario.")) return;
  form.reset();
  resetPhoto();
  for (const name of ["customer", "service", "number"]) input(name).setCustomValidity("");
  invalidate();
  startReceipt();
  status.textContent = "";
  input("customer").focus();
});

const pageWidth = 576;
const pageHeight = 720;
const margin = 36;
const bodyWidth = pageWidth - margin * 2;
const navy = "#102f49";
const teal = "#08777d";
const ink = "#18394c";
const pale = "#eaf4f5";
const line = "#aac2ca";

function visibleDate(value) {
  return value ? value.split("-").reverse().join("/") : "";
}

function lines(context, text, width) {
  return String(text).split(/\r?\n/).flatMap(paragraph => {
    const output = [];
    let current = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const joined = current ? current + " " + word : word;
      if (context.measureText(joined).width <= width) {
        current = joined;
        continue;
      }
      if (current) output.push(current);
      current = "";
      for (const character of word) {
        if (current && context.measureText(current + character).width > width) {
          output.push(current);
          current = "";
        }
        current += character;
      }
    }
    output.push(current);
    return output;
  });
}

function drawReceipt(data, picture) {
  const pages = [];
  let context;
  let y;
  function font(size, bold = false) {
    context.font = (bold ? "700 " : "400 ") + size + "px Arial, sans-serif";
  }
  function text(value, x, top, size, color = ink, bold = false, width = bodyWidth) {
    font(size, bold);
    context.fillStyle = color;
    context.fillText(value, x, top, width);
  }
  function startPage() {
    const canvas = document.createElement("canvas");
    canvas.width = pageWidth * 2;
    canvas.height = pageHeight * 2;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Página " + (pages.length + 1) + " de la cotización");
    pages.push(canvas);
    context = canvas.getContext("2d", { alpha: false });
    context.scale(2, 2);
    context.textBaseline = "top";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, pageWidth, pageHeight);
    context.fillStyle = navy;
    context.fillRect(0, 0, pageWidth, 70);
    context.fillStyle = teal;
    context.fillRect(0, 70, pageWidth, 4);
    text("💧", margin, 20, 18);
    const nameX = margin + 24;
    text("Water", nameX, 18, 21, "#fff", true);
    text("Guru", nameX + context.measureText("Water").width, 18, 21, "#00b4d8", true);
    text("OsmosisPR.com · Puerto Rico", margin + 24, 44, 10, "#fff");
    context.textAlign = "right";
    text("COTIZACIÓN DE INSTALACIÓN O SERVICIO", pageWidth - margin, 20, 11.6, "#fff", true, 320);
    text(data.number + "  |  " + visibleDate(data.issued), pageWidth - margin, 43, 9.5, "#fff", false, 278);
    context.textAlign = "left";
    y = 92;
    text(data.number + "  ·  Página " + pages.length, margin, 689, 9, "#496571");
  }
  function reserve(height) {
    if (y + height > 670) startPage();
  }
  function heading(title, height) {
    reserve(height + 32);
    context.fillStyle = pale;
    context.fillRect(margin, y, bodyWidth, 21);
    text(title, margin + 8, y + 5, 10, navy, true);
    y += 29;
  }
  function grid(rows, show = true) {
    const prepared = rows.map(row => {
      const width = (bodyWidth - (row.length - 1) * 20) / row.length;
      const cells = row.map(([label, value]) => {
        font(10, true);
        return { label, content: lines(context, value || "—", width) };
      });
      return { width, cells, height: 14 + Math.max(...cells.map(cell => cell.content.length)) * 13 + 5 };
    });
    if (!show) return prepared.reduce((height, row) => height + row.height, 0);
    for (const row of prepared) {
      reserve(row.height);
      row.cells.forEach(({ label, content }, index) => {
        const x = margin + index * (row.width + 20);
        text(label, x, y, 9, "#496571");
        content.forEach((value, i) => text(value, x, y + 12 + 13 * i, 10, ink, true, row.width));
      });
      y += row.height;
    }
    y += 5;
  }
  function section(title, rows) {
    heading(title, grid(rows, false) + 5);
    grid(rows);
  }
  startPage();
  section("DATOS DEL CLIENTE", [
    [["Nombre", data.customer], ["Teléfono", data.phone]],
    [["Dirección del servicio", data.address], ["Municipio", data.town]],
    [["Correo electrónico", data.email], ["Fecha del servicio", visibleDate(data.installed)]],
  ]);
  section("SERVICIO", [
    [["Descripción", data.service]],
    [["Presión medida", data.psi ? data.psi + " PSI" : ""], ["Prueba de funcionamiento", data.tested]],
  ]);
  section("PAGO", [
    [["Servicio", dollars(data.cost)], ["IVU", dollars(data.tax)], ["Total", dollars(data.total)]],
    [["Pagado", dollars(data.paid)], ["Balance", dollars(data.total - data.paid)], ["Método", data.method]],
    ...(data.reference ? [[["Referencia", data.reference]]] : []),
  ]);
  if (data.warranty) {
    font(9.5);
    const detail = lines(context, data.warranty, bodyWidth);
    heading("GARANTÍA Y CONDICIONES", detail.length * 13 + 8);
    detail.forEach((value, index) => text(value, margin, y + index * 13, 9.5));
    y += detail.length * 13 + 14;
  }
  reserve(56);
  [data.customerSign, data.installerSign].forEach((name, index) => {
    const x = margin + index * (bodyWidth / 2 + 8);
    if (name) text(name, x, y + 8, 10, ink, true, bodyWidth / 2 - 22);
    context.strokeStyle = line;
    context.beginPath();
    context.moveTo(x, y + 28);
    context.lineTo(x + bodyWidth / 2 - 16, y + 28);
    context.stroke();
    text(index === 0 ? "Firma del cliente" : "Firma del instalador", x, y + 34, 9, "#496571");
  });
  y += 55;
  if (picture) {
    const ratio = Math.min(bodyWidth / picture.width, 375 / picture.height);
    const width = picture.width * ratio;
    const height = picture.height * ratio;
    heading("FOTO DEL EQUIPO", height);
    context.drawImage(picture, margin + (bodyWidth - width) / 2, y, width, height);
  }
  return pages;
}

function jpeg(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("JPEG")), "image/jpeg", .88));
}

// Embed each rendered page as a JPEG. Write byte offsets for the PDF cross-reference table.
async function makePdf(pages) {
  const encode = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const part = typeof value === "string" ? encode.encode(value) : value;
    chunks.push(part);
    length += part instanceof Blob ? part.size : part.byteLength;
  }
  function object(id, body, payload) {
    offsets[id] = length;
    append(id + " 0 obj\n" + body);
    if (payload) {
      append("\nstream\n");
      append(payload);
      append("\nendstream");
    }
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  append(new Uint8Array([37, 226, 227, 207, 211, 10]));
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>");
  for (const [index, page] of pages.entries()) {
    const id = 3 + index * 3;
    const image = await jpeg(page);
    const paint = "q " + pageWidth + " 0 0 " + pageHeight + " 0 0 cm /Im0 Do Q\n";
    object(id, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pageWidth + " " + pageHeight
      + "] /Resources << /XObject << /Im0 " + (id + 1) + " 0 R >> >> /Contents " + (id + 2) + " 0 R >>");
    object(id + 1, "<< /Type /XObject /Subtype /Image /Width " + page.width + " /Height " + page.height
      + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + image.size + " >>", image);
    object(id + 2, "<< /Length " + paint.length + " >>", encode.encode(paint));
  }
  const xref = length;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  offsets.slice(1).forEach(offset => append(String(offset).padStart(10, "0") + " 00000 n \n"));
  append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(chunks, { type: "application/pdf" });
}

function supportsFileShare() {
  try {
    return Boolean(file && navigator.canShare?.({ files: [file] }) && navigator.share);
  } catch {
    return false;
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  for (const name of ["customer", "service", "number"]) {
    input(name).setCustomValidity(input(name).value.trim() ? "" : "Completa este campo.");
  }
  updateTotals();
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, typeof value === "string" ? value.trim().replace(/\s+/g, " ") : value]));
  const { photo: ignored, ...fields } = values;
  const data = { ...fields, cost: cents(fields.cost), tax: cents(fields.tax), paid: cents(fields.paid) };
  data.total = data.cost + data.tax;
  invalidate();
  const current = revision;
  byId("generate").disabled = true;
  status.textContent = "Generando PDF…";
  try {
    const pages = drawReceipt(data, photo);
    const blob = await makePdf(pages);
    if (current !== revision) return;
    const safeNumber = data.number.replace(/[^a-z0-9_-]/gi, "-");
    file = new File([blob], "Cotizacion-OsmosisPR-" + safeNumber + ".pdf", { type: "application/pdf" });
    receipt = data;
    pdfUrl = URL.createObjectURL(file);
    download.href = pdfUrl;
    download.download = file.name;
    byId("preview").replaceChildren(...pages);
    const canShare = supportsFileShare();
    shareButton.hidden = !canShare;
    shareNote.textContent = canShare
      ? "«Compartir PDF» envía el archivo desde el menú del teléfono. Los botones de WhatsApp y correo abren un mensaje al cliente para que adjuntes el PDF."
      : "Descarga el PDF. Luego abre WhatsApp o correo y adjunta el archivo al mensaje.";
    result.hidden = false;
    status.textContent = "";
    byId("result-title").focus({ preventScroll: true });
    result.scrollIntoView({ block: "start" });
  } catch {
    if (current === revision) status.textContent = "No se pudo generar la cotización. Intenta de nuevo o quita la foto.";
  } finally {
    if (!input("photo").files.length || photo) byId("generate").disabled = false;
  }
});

shareButton.addEventListener("click", async () => {
  if (!supportsFileShare()) return;
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error.name !== "AbortError") shareNote.textContent = "Descarga el PDF y adjúntalo desde WhatsApp o tu correo.";
  }
});

function message() {
  return "Hola, te envío la cotización de instalación o servicio " + receipt.number + ". Gracias por confiar en Water Guru.";
}

byId("whatsapp").addEventListener("click", () => {
  if (!receipt) return;
  let phone = receipt.phone.replace(/\D/g, "");
  if (phone.length === 10) phone = "1" + phone;
  if (phone.length < 8 || phone.length > 15) phone = "";
  shareNote.textContent = "Adjunta el PDF descargado al mensaje de WhatsApp.";
  window.open("https://wa.me/" + phone + "?text=" + encodeURIComponent(message()), "_blank", "noopener,noreferrer");
});

byId("email").addEventListener("click", () => {
  if (!receipt) return;
  shareNote.textContent = "Adjunta el PDF descargado al correo antes de enviarlo.";
  location.href = "mailto:" + encodeURIComponent(receipt.email).replace("%40", "@") +
    "?subject=" + encodeURIComponent( "Cotización Water Guru " + receipt.number) +
    "&body=" + encodeURIComponent(message());
});

startReceipt();
