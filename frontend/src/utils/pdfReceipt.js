import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

export async function makeReceiptPdf(elementId, fileName) {
  const element = document.getElementById(elementId);
  if (!element) throw new Error("Receipt could not be found.");

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: null,
  });
  const image = canvas.toDataURL("image/png");
  const pdf = new jsPDF("p", "mm", "a4");
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imageWidth = pageWidth - 20;
  const imageHeight = (canvas.height * imageWidth) / canvas.width;
  let heightLeft = imageHeight;
  let position = 10;

  pdf.addImage(image, "PNG", 10, position, imageWidth, imageHeight);
  heightLeft -= pageHeight - 20;

  while (heightLeft > 0) {
    position = heightLeft - imageHeight + 10;
    pdf.addPage();
    pdf.addImage(image, "PNG", 10, position, imageWidth, imageHeight);
    heightLeft -= pageHeight - 20;
  }

  return { pdf, blob: pdf.output("blob"), fileName };
}

export async function viewReceiptPdf(elementId, fileName) {
  const { blob } = await makeReceiptPdf(elementId, fileName);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadReceiptPdf(elementId, fileName) {
  const { pdf } = await makeReceiptPdf(elementId, fileName);
  pdf.save(fileName);
}
