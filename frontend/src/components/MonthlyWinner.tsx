import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { firstWinnerMonth, loadMonthlyWinner, winnerPortraitUrl, type MonthlyWinnerRecord } from "../lib/monthlyWinner";
import "./MonthlyWinner.css";

const monthFormatter = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

const confettiColors = ["#6395d2", "#d86c79", "#a87bd6", "#d2a344", "#55a991", "#e18ab1", "#d88b56"];
const between = (min: number, max: number) => min + Math.random() * (max - min);

function confettiBurst() {
  return Array.from({ length: 20 }, (_, index) => ({
    left: between(3, 97),
    top: between(2, 68),
    delay: between(0, 280),
    duration: between(850, 1550),
    drift: between(-52, 52),
    fall: between(65, 155),
    spin: between(-320, 320),
    color: confettiColors[index % confettiColors.length],
    size: between(3, 7),
  })).sort((a, b) => a.delay + a.duration - b.delay - b.duration);
}

export default function MonthlyWinner() {
  const section = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(false);
  const burstSequence = useRef(0);
  const [bursts, setBursts] = useState<{ id: number; pieces: ReturnType<typeof confettiBurst> }[]>([]);
  const [ambient] = useState(() => Array.from({ length: 8 }, (_, index) => ({
    left: between(3, 97),
    delay: between(-19, -1),
    duration: between(15, 24),
    drift: between(-32, 32),
    color: confettiColors[index % confettiColors.length],
  })));
  const [selectedMonth, setSelectedMonth] = useState(firstWinnerMonth);
  const month = monthFormatter.format(new Date(`${selectedMonth}-01T00:00:00Z`));
  const [record, setRecord] = useState<{ month: string; winner: MonthlyWinnerRecord | null } | null>(null);
  const winner = record?.month === selectedMonth ? record.winner : null;

  useEffect(() => {
    const controller = new AbortController();
    loadMonthlyWinner(selectedMonth, controller.signal).then(winner => {
      if (!controller.signal.aborted) setRecord({ month: selectedMonth, winner });
    }).catch(() => {});
    return () => controller.abort();
  }, [selectedMonth]);

  useEffect(() => {
    if (!section.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setRevealed(true);
      observer.disconnect();
    }, { threshold: 0.18 });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={section} id="explore" className="monthly-winner" data-revealed={revealed} aria-labelledby="monthly-winner-title">
      <div className="monthly-winner-light" aria-hidden="true" />
      <div className="monthly-winner-confetti" aria-hidden="true">
        {ambient.map(piece => (
          <span key={piece.left} style={{
            left: `${piece.left}%`,
            backgroundColor: piece.color,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            "--confetti-drift": `${piece.drift}px`,
          } as CSSProperties}/>
        ))}
      </div>
      {bursts.map(({ id, pieces }) => <div key={id} className="monthly-winner-burst" aria-hidden="true">
        {pieces.map((piece, index) => (
          <span key={index} onAnimationEnd={index === pieces.length - 1 ? () => setBursts(active => active.filter(burst => burst.id !== id)) : undefined} style={{
            left: `${piece.left}%`,
            top: `${piece.top}%`,
            width: piece.size,
            height: piece.size * 1.6,
            backgroundColor: piece.color,
            animationDelay: `${piece.delay}ms`,
            animationDuration: `${piece.duration}ms`,
            "--burst-drift": `${piece.drift}px`,
            "--burst-fall": `${piece.fall}px`,
            "--burst-spin": `${piece.spin}deg`,
          } as CSSProperties}/>
        ))}
      </div>)}
      <div className="monthly-winner-layout">
        <div className="monthly-winner-copy">
          <div className="monthly-winner-date"><Trophy size={16} aria-hidden="true" /><span aria-live="polite">{month}</span></div>
          <h2 id="monthly-winner-title">Winner of<br /> <em>the Month</em></h2>
          {winner ? <div className="monthly-winner-story">
            <h3>Why they won</h3>
            <p>{winner.story}</p>
          </div> : <p className="monthly-winner-status">Winner to be announced</p>}
          <nav className="monthly-winner-months" aria-label="Winner months">
            <button type="button" aria-label="Previous month" disabled={selectedMonth === firstWinnerMonth}
              onClick={() => setSelectedMonth(value => value === firstWinnerMonth ? value : shiftMonth(value, -1))}>
              <ChevronLeft size={20} aria-hidden="true"/>
            </button>
            <button type="button" aria-label="Next month" onClick={() => setSelectedMonth(value => shiftMonth(value, 1))}>
              <ChevronRight size={20} aria-hidden="true"/>
            </button>
          </nav>
        </div>
        <figure key={month} className="monthly-winner-frame">
          <button type="button" className="monthly-winner-celebrate" aria-label={winner ? `Celebrate ${winner.name}` : "Celebrate with confetti"} onClick={() => {
            const nextBurst = { id: ++burstSequence.current, pieces: confettiBurst() };
            setBursts(active => [...active, nextBurst]);
          }}>
            <img src={winner?.has_portrait ? winnerPortraitUrl(selectedMonth) : "/monthly-winner-trophy.webp"} alt={winner?.has_portrait ? `Portrait of ${winner.name}` : "Brushed brass star trophy"} width={960} height={1200} loading="lazy" decoding="async" />
          </button>

          {winner && <figcaption>{winner.name}</figcaption>}
        </figure>
      </div>
    </section>
  );
}
