// Blue Dots lockup: navy wordmark in light mode, light wordmark in dark mode.
export function PilotLogo({ height = 44 }: { height?: number }) {
  return (
    <span className="inline-block leading-none">
      <img src="/brand/blue-dots-logo.png" alt="Blue Dots" width={885} height={284} style={{ height, width: "auto" }} className="dark:hidden" draggable={false} />
      <img src="/brand/blue-dots-logo-dark.png" alt="Blue Dots" width={885} height={284} style={{ height, width: "auto" }} className="hidden dark:inline" draggable={false} />
    </span>
  );
}

