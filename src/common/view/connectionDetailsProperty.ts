/**
 * connectionDetailsProperty.ts
 *
 * A spoken account of the link to the Geiger counter: where it stands, and what
 * went wrong if something did. The Device screen's summary carries it live, and
 * the screen view announces it when it changes.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringManager } from "../../i18n/StringManager.js";
import { ConnectionState } from "../model/ConnectionState.js";
import type { GeigerCountSource } from "../model/GeigerCountSource.js";
import { createConnectionErrorTextProperty } from "./connectionErrorTextProperty.js";

/** Creates the live description of the connection, plus its teardown. */
export function createConnectionDetailsProperty(geigerSource: GeigerCountSource): {
  readonly property: TReadOnlyProperty<string>;
  readonly dispose: () => void;
} {
  const strings = StringManager.getInstance().getDeviceA11yStrings().connection;
  const { errorTextProperty, disposeErrorText } = createConnectionErrorTextProperty(geigerSource);

  const property = new DerivedProperty(
    [
      geigerSource.connectionStateProperty,
      errorTextProperty,
      strings.disconnectedStringProperty,
      strings.connectingStringProperty,
      strings.connectedStringProperty,
      strings.errorStringProperty,
    ],
    (state, errorText, disconnected, connecting, connected, errored) => {
      const sentences = {
        [ConnectionState.DISCONNECTED]: disconnected,
        [ConnectionState.CONNECTING]: connecting,
        [ConnectionState.CONNECTED]: connected,
        [ConnectionState.ERROR]: errored,
      };
      return `${sentences[state]} ${errorText}`.trim();
    },
  );

  return {
    property,
    dispose: () => {
      property.dispose();
      disposeErrorText();
    },
  };
}
