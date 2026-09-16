/** Im Browser: Etikettenbogen in einem neuen Fenster öffnen und den Druckdialog starten. */
export function printHtml(html: string): Promise<void> {
  const target = window.open('', '_blank');
  if (!target) {
    return Promise.reject(
      new Error('Der Druck wurde vom Browser blockiert. Bitte Pop-ups für diese Seite erlauben.'),
    );
  }

  target.document.open();
  target.document.write(html);
  target.document.close();
  target.focus();
  target.setTimeout(() => target.print(), 400);
  return Promise.resolve();
}

/** Im Browser bietet der Druckdialog „Als PDF speichern“ an. */
export function sharePdf(html: string): Promise<void> {
  return printHtml(html);
}
