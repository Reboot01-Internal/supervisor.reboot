import { Crown, Sparkles } from "lucide-react";
import "./RustAchievementBadge.css";

export default function RustAchievementBadge({ count, profile = false }: { count?: number; profile?: boolean }) {
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) return null;
  const label = `${count} talent${count === 1 ? "" : "s"} completed Rust under this supervisor (all time)`;
  return (
    <span
      className={`rust-award${profile ? " rust-award-profile" : ""}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <span className="rust-award-medallion" aria-hidden="true">
        <Crown className="rust-award-crown" size={profile ? 24 : 15} strokeWidth={1.8} />
        <Sparkles className="rust-award-spark" size={profile ? 11 : 8} strokeWidth={2} />
      </span>
      <span className="rust-award-copy" aria-hidden="true">
        <span className="rust-award-count">{count.toLocaleString("en-US")}</span>
        <span className="rust-award-label">{profile ? (count === 1 ? "Rust completion" : "Rust completions") : "Rust"}</span>
      </span>
      {profile && <span className="rust-award-lifetime" aria-hidden="true">All time</span>}
    </span>
  );
}
