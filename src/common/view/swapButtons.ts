/**
 * swapButtons.ts
 *
 * Shows one of two sets of buttons that take turns in the same place, such as
 * Record and Stop, without losing keyboard focus. Hiding the focused button on
 * its own drops focus to the page body, so a keyboard user would have to start
 * again from the top after every press.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { Node } from "scenerystack/scenery";

/**
 * Keeps visibility, and focus if a hidden button had it, following a Property.
 *
 * @param isOnProperty - which set to show
 * @param onButtons - shown while the Property is true
 * @param offButtons - shown while it is false
 * @returns a function that stops following the Property
 */
export function swapButtons(
  isOnProperty: TReadOnlyProperty<boolean>,
  onButtons: readonly Node[],
  offButtons: readonly Node[],
): () => void {
  const listener = (isOn: boolean): void => {
    const shown = isOn ? onButtons : offButtons;
    const hidden = isOn ? offButtons : onButtons;
    const hadFocus = hidden.some((button) => button.focused);

    // The replacement has to be visible before it can take focus, and the
    // pressed button has to keep focus until then.
    for (const button of shown) {
      button.visible = true;
    }
    if (hadFocus) {
      shown[0]?.focus();
    }
    for (const button of hidden) {
      button.visible = false;
    }
  };
  isOnProperty.link(listener);
  return () => isOnProperty.unlink(listener);
}
