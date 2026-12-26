import { useRef, useState } from "react";
import board from "@/assets/fight-board.webp.asset.json";

// The owner-marked wooden board at the mouth of the battleground road, in world px.
// FEET are where he drew its two posts rising from the ground; the picture is sheared so the
// right post stands on its own (higher) mark while both posts stay upright.
const FEET = { left: { x: 1239, y: 689 }, right: { x: 1425, y: 653 } };
// Where the posts' centres and feet sit in the picture, as fractions of its width and height.
const POSTS = { left: .1238, right: .8768, foot: .979 };
const ASPECT = 810 / 844;
const WIDTH = (FEET.right.x - FEET.left.x) / (POSTS.right - POSTS.left);
const HEIGHT = WIDTH * ASPECT;
const SHEAR = Math.atan2(FEET.right.y - FEET.left.y, FEET.right.x - FEET.left.x);
// A tap is shorter than the press animation, so the button stays down at least this long.
const PRESS_MS = 160;

export function FightBoard({ onFight }: { onFight?: () => void }) {
  const [pressed, setPressed] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downAt = useRef(0);
  const press = () => {
    if (release.current) clearTimeout(release.current);
    downAt.current = performance.now();
    setPressed(true);
  };
  const lift = () => {
    if (release.current) clearTimeout(release.current);
    release.current = setTimeout(() => setPressed(false), Math.max(0, PRESS_MS - (performance.now() - downAt.current)));
  };
  return (
    <div
      data-testid="fight-board"
      className="fight-board absolute"
      style={{
        left: FEET.left.x - POSTS.left * WIDTH, top: FEET.left.y - POSTS.foot * HEIGHT, width: WIDTH, height: HEIGHT,
        transform: `skewY(${SHEAR}rad)`, transformOrigin: `${POSTS.left * 100}% ${POSTS.foot * 100}%`,
      }}
    >
      <span className="fight-board-shadow" style={{ left: `${POSTS.left * 100}%` }} />
      <span className="fight-board-shadow" style={{ left: `${POSTS.right * 100}%` }} />
      <img src={board.url} alt="" draggable={false} decoding="async" className="pointer-events-none absolute inset-0 h-full w-full max-w-none select-none" />
      {/* The board's face stays empty: the owner will say what goes on it. */}
      <span className="fight-board-chain" style={{ left: '33%' }} />
      <span className="fight-board-chain" style={{ left: '67%' }} />
      <button
        type="button"
        data-testid="fight-button"
        data-pressed={pressed}
        className="fight-button"
        onPointerDown={press}
        onPointerUp={lift}
        onPointerLeave={lift}
        onPointerCancel={lift}
        onKeyDown={event => { if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) press(); }}
        onKeyUp={lift}
        onClick={onFight}
      >
        <span className="fight-button-cap">FIGHT</span>
      </button>
    </div>
  );
}
