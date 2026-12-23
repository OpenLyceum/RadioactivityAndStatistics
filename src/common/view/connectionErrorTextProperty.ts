/**
 * connectionErrorTextProperty.ts
 *
 * Words the counter's most recent failure in the current language, for both the
 * source panel and the screen summary. Only a message that came from the browser
 * is passed through as it was given.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { StringManager } from "../../i18n/StringManager.js";
import { GeigerErrorKind } from "../hardware/GeigerTransport.js";
import type { GeigerConnectionError, GeigerCountSource } from "../model/GeigerCountSource.js";

/** Creates the text of the current failure, which is empty when there is none. */
export function createConnectionErrorTextProperty(geigerSource: GeigerCountSource): {
  readonly errorTextProperty: TReadOnlyProperty<string>;
  readonly disposeErrorText: () => void;
} {
  const strings = StringManager.getInstance().getSourceStrings();

  const errorTextProperty = new DerivedProperty(
    [
      geigerSource.connectionErrorProperty,
      strings.errorDisconnectedStringProperty,
      strings.errorNotRespondingStringProperty,
      strings.errorWrongDeviceStringProperty,
      strings.unsupportedBrowserStringProperty,
      strings.errorUnreachableStringProperty,
      strings.errorSettingsFailedStringProperty,
      strings.errorOtherPatternStringProperty,
    ],
    (
      error: GeigerConnectionError | null,
      disconnected,
      notResponding,
      wrongDevice,
      unsupported,
      unreachable,
      settingsFailed,
      otherPattern,
    ): string => {
      switch (error?.kind) {
        case undefined:
          return "";
        case GeigerErrorKind.DISCONNECTED:
          return disconnected;
        case GeigerErrorKind.NOT_RESPONDING:
          return notResponding;
        case GeigerErrorKind.WRONG_DEVICE:
          return wrongDevice;
        case GeigerErrorKind.UNSUPPORTED:
          return unsupported;
        case GeigerErrorKind.UNREACHABLE:
          return unreachable;
        case GeigerErrorKind.SETTINGS_FAILED:
          return settingsFailed;
        default:
          return StringUtils.fillIn(otherPattern, { detail: error?.detail ?? "" });
      }
    },
  );

  return { errorTextProperty, disposeErrorText: () => errorTextProperty.dispose() };
}
