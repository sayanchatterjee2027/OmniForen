import { toast } from "sonner";
import { trackActivity } from "./activity";

/** Opens the browser print dialog; warns when the site runs inside a frame that may block printing. */
export function printReport() {
  trackActivity({event:"print_request"});
  const framed = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  try {
    window.print();
  } catch {
    /* handled below */
  }
  if (framed) {
    toast.info("If the print window didn't open, open the site in a new tab and try again.", {
      action: { label: "Open in new tab", onClick: () => window.open(window.location.href, "_blank", "noopener") },
    });
  }
}
