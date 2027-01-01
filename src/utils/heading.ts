// Not in TypeScript's DOM types. Only Safari has the heading.
type SafariOrientationEvent = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};
type OrientationEventClass = {
  requestPermission?: () => Promise<PermissionState>;
};

// Direction that the top of the device points in, clockwise from north
function getDeviceHeading(event: SafariOrientationEvent): number | null {
  const { webkitCompassHeading } = event;
  if (typeof webkitCompassHeading === "number") {
    // Negative when the compass has no reading
    return webkitCompassHeading >= 0 ? webkitCompassHeading : null;
  }
  // Without `absolute`, alpha is relative to an arbitrary direction
  if (event.absolute && event.alpha !== null) return 360 - event.alpha;
  return null;
}

// Report the direction that the top of the screen points in, in whole degrees
// clockwise from north. Never calls back on devices without a compass. Browsers
// that have to ask for permission only do so after a tap, and onNeedsTap is
// called if there wasn't one. Returns a function that stops the updates.
export function watchHeading(
  onHeading: (degrees: number) => void,
  onNeedsTap: () => void,
): () => void {
  if (!("DeviceOrientationEvent" in window)) return () => {};

  let stopped = false;
  let lastHeading: number | null = null;

  const handleOrientation = (event: Event) => {
    const deviceHeading = getDeviceHeading(event as SafariOrientationEvent);
    if (deviceHeading === null) return;

    const screenAngle = window.screen.orientation?.angle ?? 0;
    const heading = Math.round(deviceHeading + screenAngle) % 360;
    if (heading === lastHeading) return;
    lastHeading = heading;
    onHeading(heading);
  };

  // Chrome only reports the compass direction in the "absolute" event, and
  // Safari only has the other one
  const events = ["deviceorientationabsolute", "deviceorientation"];
  const listen = () => {
    if (stopped) return;
    events.forEach((name) => window.addEventListener(name, handleOrientation));
  };

  const { requestPermission } =
    DeviceOrientationEvent as unknown as OrientationEventClass;
  if (requestPermission) {
    requestPermission
      .call(DeviceOrientationEvent)
      .then((permission) => {
        if (permission === "granted") listen();
      })
      .catch((error) => {
        if (error?.name === "NotAllowedError" && !stopped) onNeedsTap();
        else console.warn("Compass is not available:", error);
      });
  } else {
    listen();
  }

  return () => {
    stopped = true;
    events.forEach((name) =>
      window.removeEventListener(name, handleOrientation),
    );
  };
}
