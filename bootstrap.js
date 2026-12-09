// Keep import, manifest, and compatibility failures visible instead of a blank preview.
import("./app.js").catch(error => {
  console.error("Preview could not start", error);
  document.body.dataset.ready = "error";
  const panel = document.getElementById("error");
  panel.hidden = false;
  panel.replaceChildren();
  const message = document.createElement("p");
  message.textContent = "โหลดพรีวิวไม่สำเร็จ: " + error.message;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "ลองโหลดใหม่";
  retry.addEventListener("click", () => location.reload());
  panel.append(message, retry);
});
