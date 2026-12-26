// Closed-eye geometry measured from the two head models (front-projected x,y; model units).
// `lash` is the lid margin (the groove between upper and lower lid) for the LEFT-hand eye as |x|;
// the other eye is the mirror image (checked on both models: left/right differ by < 0.003).
// `lid` is the soft shading ellipse over the upper eyelid (between the crease and the lash line).
export const EYES = {
  male: {
    lash: { x: [0.115, 0.134, 0.153, 0.172, 0.191, 0.21, 0.23, 0.249, 0.268, 0.287, 0.306], y: [0.211, 0.207, 0.205, 0.203, 0.203, 0.204, 0.207, 0.211, 0.216, 0.223, 0.232] },
    lid: { cx: 0.222, cy: 0.232, rx: 0.118, ry: 0.034 },
  },
  female: {
    lash: { x: [0.115, 0.134, 0.152, 0.171, 0.19, 0.208, 0.227, 0.245, 0.264, 0.283, 0.301, 0.32], y: [0.176, 0.174, 0.173, 0.171, 0.169, 0.168, 0.169, 0.171, 0.176, 0.183, 0.193, 0.207] },
    lid: { cx: 0.222, cy: 0.202, rx: 0.12, ry: 0.036 },
  },
}
