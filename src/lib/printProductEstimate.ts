// Estimates never use the save-and-print invoice flow.
export async function printProductEstimate(html: string, fileName: string) {
  const target = window.open("", "_blank");
  if (!target) throw new Error("Allow popups to download the estimate PDF.");
  target.opener = null;
  try {
    target.document.open();
    target.document.write(html);
    target.document.close();
    target.document.title = `${fileName}.pdf`;

    // Let photos render, without hanging on a slow or broken vendor image.
    const pending = Array.from(target.document.images).filter((image) => !image.complete);
    if (pending.length) {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.allSettled(pending.map((image) => image.decode())),
          new Promise<void>((resolve) => { timeout = setTimeout(resolve, 2500); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    }
    if (target.closed) throw new Error("Print window closed.");
    target.focus();
    target.print();
  } catch {
    target.close();
    throw new Error("Could not print the estimate. Please try downloading it again.");
  }
}
