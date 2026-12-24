<script lang="ts">
  // The robot's face. It looks where the pointer is, blinks, and glances around while it works.
  let { size = 16, busy = false, look = { x: 0, y: 0 } }: { size?: number; busy?: boolean; look?: { x: number; y: number } } = $props();
</script>

<svg class={{ busy }} width={size * 1.1} height={size} viewBox="0 0 24 22" aria-hidden="true">
  <path class="antenna" d="M12 7V3.4" />
  <circle class="lamp" cx="12" cy="2.4" r="1.9" />
  <rect class="ear" x="0.2" y="11" width="3" height="5" rx="1.2" />
  <rect class="ear" x="20.8" y="11" width="3" height="5" rx="1.2" />
  <rect class="head" x="2" y="6" width="20" height="15" rx="5" />
  <rect class="visor" x="4.6" y="9.2" width="14.8" height="7.6" rx="3.4" />
  <g class="gaze" transform="translate({look.x * 1.5} {look.y * 0.9})">
    <g class="eyes">
      <rect x="7.4" y="11" width="2.7" height="4" rx="1.3" />
      <rect x="13.9" y="11" width="2.7" height="4" rx="1.3" />
    </g>
  </g>
</svg>

<style>
  svg {
    display: block;
    flex: none;
    overflow: visible;
  }

  .antenna {
    fill: none;
    stroke: var(--shell, currentColor);
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  .head,
  .ear {
    fill: var(--shell, currentColor);
  }

  .lamp {
    fill: var(--lamp, #e2ac5c);
  }

  .visor {
    fill: #17121b;
  }

  .eyes {
    fill: var(--eyes, #8fe3dc);
    transform-box: fill-box;
    transform-origin: 50% 50%;
    animation: blink 4.6s infinite;
  }

  .busy .eyes {
    animation: glance 1.7s ease-in-out infinite;
  }

  .busy .lamp {
    animation: lamp 0.85s ease-in-out infinite alternate;
  }

  @keyframes blink {
    0%, 94%, 100% { transform: none; }
    97% { transform: scaleY(0.1); }
  }

  @keyframes glance {
    0%, 100% { transform: translateX(-1.7px); }
    50% { transform: translateX(1.7px); }
  }

  @keyframes lamp {
    from { opacity: 0.35; }
  }
</style>
