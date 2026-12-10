// Keep import, manifest, and compatibility failures visible instead of a blank preview.
import("./app.js").catch(async error => {
  // An already-open document can request an old snapshot after an atomic deploy.
  // If that revision has been retired, reopen the newly published document once.
  try {
    const response=await fetch(new URL("./catalog.json",document.baseURI),{cache:"no-store",signal:AbortSignal.timeout(10000)});
    const current=await response.json();
    const old=new URL(import.meta.url).pathname.match(/\/snapshots\/([a-f0-9]{64})\//)?.[1];
    const url=new URL(location.href);
    if(response.ok&&old&&/^[a-f0-9]{64}$/.test(current.buildId)&&current.buildId!==old&&url.searchParams.get("preview-build")!==current.buildId.slice(0,16)){
      url.searchParams.set("preview-build",current.buildId.slice(0,16));location.replace(url.href);return;
    }
  } catch {}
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
