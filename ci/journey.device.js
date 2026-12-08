// Emulates a phone from the journey keys, on the page that reports the
// emulated device.
export default {
  name: "Smoke device",
  startUrl: process.env.SITE_WEIGHT_SMOKE_URL,
  viewport: {
    width: 412,
    height: 823,
  },
  deviceScaleFactor: 1.75,
  userAgent: "site-weight smoke (journey)",
  isMobile: true,
  hasTouch: true,
  settle: {
    extraMs: 100,
    pauseMs: 0,
  },
  steps: [
    {
      name: "Home",
      action: "noop",
    },
    {
      name: "Device",
      action: "goto",
      url: `${process.env.SITE_WEIGHT_SMOKE_URL}device/`,
    },
  ],
};
