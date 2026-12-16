import { useEffect, useId, type RefObject } from 'react';
import { Bluetooth, Download, Gamepad2, HelpCircle, Mountain, X, Zap } from 'lucide-react';

interface HelpDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
}

export function HelpDialog({ dialogRef }: HelpDialogProps) {
  const titleId = useId();

  // Light-dismiss fallback for browsers where <dialog closedby="any"> is not yet supported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = e.target === dialog && isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && e.target === dialog && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [dialogRef]);

  return (
    <dialog
      ref={dialogRef}
      className="help-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="help-dialog-header">
        <div className="help-dialog-title-row">
          <HelpCircle size={18} style={{ color: '#ff9830' }} />
          <h1 id={titleId} className="help-dialog-title">
            Victory Telemetry — Quick Guide &amp; Controls
          </h1>
        </div>
        <form method="dialog">
          <button
            type="submit"
            className="btn-ghost btn-icon"
            aria-label="Close help guide"
            {...({ autofocus: '' } as Record<string, string>)}
          >
            <X size={15} />
          </button>
        </form>
      </div>

      <div className="help-dialog-body">
        <div className="help-grid">
          {/* 1. Hardware & BLE Pairing */}
          <div className="help-card">
            <div className="help-card-title">
              <Bluetooth size={15} style={{ color: '#5794f2' }} />
              <span>1. Connecting Hardware (Chrome / Edge)</span>
            </div>
            <ul className="help-list">
              <li>
                <strong>Connect Victory:</strong> Pairs your JetBlack Victory via BLE FTMS (`0x1826`) for live power, cadence, speed, bridged HR, and resistance control. Close Zwift/phone apps first so BLE isn&apos;t occupied.
              </li>
              <li>
                <strong>+ HR Strap:</strong> Optional direct BLE pairing if your HR strap isn&apos;t bridged through the Victory.
              </li>
              <li>
                <strong>+ Zwift Click / + 2nd Controller:</strong> Wake your controller by pressing a button, then pair Left and Right units for virtual shifting &amp; hands-free cockpit control.
              </li>
            </ul>
          </div>

          {/* 2. Zwift Controller Cockpit Map */}
          <div className="help-card">
            <div className="help-card-title">
              <Gamepad2 size={15} style={{ color: '#b877d9' }} />
              <span>2. Hands-Free Zwift Controller Map</span>
            </div>
            <ul className="help-list">
              <li>
                <strong>Left / Right Shift Paddles:</strong> Shift Virtual Gears `1–24` (or keyboard `↑`/`↓`). On SIM courses, gears act as a 24-speed drivetrain ratio over the hill grade.
              </li>
              <li>
                <strong>Left D-Pad (in ERG Mode):</strong> `Up / Down` nudges target watts <strong>±5 W</strong> (`ERG Bias`). `Right` skips interval; `Left` extends current interval <strong>+60s</strong>.
              </li>
              <li>
                <strong>Left D-Pad (in SIM / Free-Ride):</strong> `Up` logs <strong>+25g Carbs</strong>, `Down` logs <strong>+1 Bottle</strong>, `Left / Right` toggles <strong>Pause / Resume</strong>.
              </li>
              <li>
                <strong>Right Face Buttons (Any Mode):</strong> `A` logs <strong>+25g Carbs</strong>, `B` logs <strong>+1 Bottle</strong>, `Z / Y` toggles <strong>Pause / Resume</strong>.
              </li>
            </ul>
          </div>

          {/* 3. Workouts & Ironman Course Modes */}
          <div className="help-card">
            <div className="help-card-title">
              <Mountain size={15} style={{ color: '#73bf69' }} />
              <span>3. Workouts &amp; Ironman Race Prep (IMLP &amp; Ottawa)</span>
            </div>
            <ul className="help-list">
              <li>
                <strong>FTP &amp; WT (lbs):</strong> Saved automatically. Powers your Z1–Z5 zones, W/kg, ERG targets, and physics-solved <strong>5:00 IMLP Benchmarks</strong>.
              </li>
              <li>
                <strong>Structured Workouts:</strong> Hold automatic FTMS ERG target watts per interval. Includes 9 dedicated <strong>IMLP 5-Hr Goal</strong> workouts + a <strong>32-Week Plan</strong> synced to your Race Date.
              </li>
              <li>
                <strong>Course Sim (IMLP &amp; IM Ottawa + GPX):</strong> Toggle <strong>Ironman Race</strong> in the top bar to ride <strong>Ironman Lake Placid</strong> (`112 mi • 7,100 ft`), <strong>Ironman Ottawa</strong> (`112 mi • 2.75 parkway loops`), or any `.gpx` file in either `SIM` (road grade) or `ERG` (climb-capped race watts) mode.
              </li>
            </ul>
          </div>

          {/* 4. Metrics & Strava / Garmin Export */}
          <div className="help-card">
            <div className="help-card-title">
              <Download size={15} style={{ color: '#ff9830' }} />
              <span>4. Strava / Garmin Export &amp; Key Metrics</span>
            </div>
            <ul className="help-list">
              <li>
                <strong>FIT / TCX / CSV Export:</strong> Pick `FIT`, `TCX`, or `CSV` next to <strong>Start Session</strong>. Clicking <strong>Complete</strong> downloads a native activity file ready to drag straight into <strong>Strava, Garmin Connect, Intervals.icu, or TrainingPeaks</strong>.
              </li>
              <li>
                <strong>NP &amp; VI (`NP / Avg W`):</strong> Keep Variability Index <strong>&le; 1.05</strong> on hilly courses so surges don&apos;t cook your marathon legs.
              </li>
              <li>
                <strong>IF &amp; Climb Cap:</strong> Full-distance Ironman bike target is typically <strong>0.70–0.75 IF</strong> with climbs capped around <strong>85% FTP</strong> (the Power card glows red if exceeded).
              </li>
            </ul>
          </div>
        </div>

        <div className="help-footer">
          <span className="help-tip">
            <Zap size={13} style={{ color: '#ff9830' }} />
            Tip: Click outside this window or press <kbd>Esc</kbd> anytime to close.
          </span>
          <form method="dialog">
            <button type="submit" className="btn-primary">
              Got It
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
