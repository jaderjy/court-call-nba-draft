export async function copyText(
  text: string,
  options?: { maskFallback?: boolean }
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (options?.maskFallback) return false;
    const dialog = document.createElement('dialog');
    dialog.className = 'ledger-copy-dialog';
    const label = document.createElement('label');
    label.textContent = 'Copy this text to share';
    const field = document.createElement('textarea');
    field.rows = 5;
    field.readOnly = true;
    field.value = text;
    label.append(field);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ledger-button';
    close.textContent = 'Close';
    close.onclick = () => dialog.close();
    dialog.append(label, close);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
    field.focus();
    field.select();
    return false;
  }
}
