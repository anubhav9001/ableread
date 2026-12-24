/** Search does nothing without words, so its button (and Enter in the box) works only once something is typed. */
export function needsWords(input: HTMLInputElement, button: HTMLButtonElement): void {
  const update = () => (button.disabled = !input.value.trim());
  input.addEventListener('input', update);
  update();
}
