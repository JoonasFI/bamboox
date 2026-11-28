// The cross in a dialog's top right corner.

/** Builds the close button for `dialog`. Put it first, so it gets the focus when the dialog opens. */
export function createCloseButton(dialog: HTMLDialogElement, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  // The cross itself is drawn in CSS, so it sits exactly in the middle of the circle.
  button.className = 'dialog-close cross';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', () => dialog.close());
  return button;
}
