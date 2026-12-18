/** Gentle motion for the error-page illustrations. The global reduced-motion rule stops all of it. */
export const SCENE_STYLES = `
  @keyframes scene-bob {
    50% { transform: translateY(-8px); }
  }
  @keyframes scene-sway {
    0%, 100% { transform: rotate(-4deg); }
    50% { transform: rotate(4deg); }
  }
  @keyframes scene-twinkle {
    0%, 100% { opacity: 0.35; }
    50% { opacity: 1; }
  }
  .bob { animation: scene-bob 4s ease-in-out infinite; transform-box: fill-box; }
  .sway { animation: scene-sway 3.5s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 0; }
  .twinkle { animation: scene-twinkle 3s ease-in-out infinite; }
  .late { animation-delay: 1.2s; }
`;
