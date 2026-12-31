import { useState, useRef, useEffect } from "react";
import "./TeamShowcase.css";
import { ArrowLeft, ArrowRight } from "lucide-react";
// Curated public team, independent of workspace accounts.
export const landingTeam = [
  {
    "name": "Fatima Almoathen",
    "username": "falmoath",
    "photo": "/team/falmoath.png",
    "role": "Head of supervisors",
    "group": "head"
  },
  {
    "name": "Yaman Al Masri",
    "username": "yalmasri",
    "role": "Tech Lead",
    "photo": "/team/yalmasri.jpg",
    "group": "tech"
  },
  {
    "name": "Ahmed Al Jamal",
    "username": "aaljamal",
    "role": "Tech Mentor",
    "photo": "/team/aaljamal.jpg",
    "group": "tech"
  },
  {
    "name": "Ahmed Abdeen",
    "username": "aabdeen",
    "role": "Tech Mentor",
    "photo": "/team/aabdeen.jpg",
    "group": "tech"
  },
  {
    "name": "Reem Alhalwachi",
    "username": "ralhalwa",
    "photo": "/reem-creator.jpg",
    "role": "Tech Mentor \u00b7 TaskFlow Creator",
    "group": "tech"
  },
  {
    "name": "Noora Qasim",
    "username": "nqasim",
    "photo": "/team/nqasim.png",
    "role": "Tech Mentor",
    "group": "tech"
  },
  {
    "name": "Abdelrahman Ahmed",
    "username": "abdeahmed",
    "photo": "/team/abdeahmed.png",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Ahmed Aburowais",
    "username": "aaburowai",
    "photo": "/team/aaburowai.png",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Ali AbdulHussain",
    "username": "aabdulhu",
    "photo": "/team/aabdulhu.jpg",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Anwar Alghanem",
    "username": "aalghanem",
    "photo": "/team/aalghanem.jpeg",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Hamza Albasara",
    "username": "haalbasara",
    "photo": "/team/haalbasara.png",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Mohamed Ahmed",
    "username": "mohamedahmed0",
    "photo": "/team/mohamedahmed0.jpeg",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Sarah Albahrani",
    "username": "salbahran",
    "photo": "/team/salbahran.jpeg",
    "role": "Supervisor",
    "group": "supervisor"
  },
  {
    "name": "Husain Fadhel",
    "username": "hufadhel",
    "photo": "/team/hufadhel.png",
    "role": "Supervisor",
    "group": "supervisor"
  }
];
export function SupervisorTeam(){
 const list = useRef<HTMLUListElement>(null);
 const count = landingTeam.length;
 const [range, setRange] = useState({start: 0, size: 5});

 useEffect(() => {
   const row = list.current!;
   const measure = () => {
     const stride = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
     if (!stride) return;
     const size = Math.max(1, Math.round(row.clientWidth / stride));
     const start = Math.max(0, Math.min(count - size, Math.round(row.scrollLeft / stride)));
     setRange(prev => prev.start === start && prev.size === size ? prev : {start, size});
   };
   const observer = new ResizeObserver(measure);
   observer.observe(row);
   observer.observe(row.children[0]);
   row.addEventListener("scroll", measure);
   measure();
   return () => {
     observer.disconnect();
     row.removeEventListener("scroll", measure);
   };
 }, [count]);

 const {start, size} = range;
 const move = (step: number) => {
   const row = list.current!;
   const last = count - size;
   const next = step > 0
     ? (start === last ? 0 : Math.min(start + size, last))
     : (start === 0 ? last : Math.floor((start - 1) / size) * size);
   setRange({start: next, size});
   row.scrollTo({left: (row.children[next] as HTMLElement).offsetLeft});
 };
 return <section id="team" className="team-showcase" aria-labelledby="team-title">
  <header className="team-showcase-heading"><span className="landing-eyebrow">03 / THE PEOPLE BEHIND THE PROGRESS</span><h2 id="team-title">Big on ideas.<br/><em>Bigger on <span className="team-people">people.
    <svg viewBox="0 0 200 22" aria-hidden="true"><path d="M4 17 Q94 0 196 8 Q151 8 105 17"/></svg>
  </span></em></h2><p>No one builds alone. Meet the supervisors and tech team helping the Reboot community find its next step.</p></header>
  <div className="team-gallery-cards" onKeyDown={event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  }}>
    <ul ref={list} className="team-card-row" tabIndex={0} aria-label="Team members">
      {landingTeam.map(member => (
        <li key={member.username}>
          <img src={member.photo} loading="lazy" alt=""/>
          <h3>{member.name}</h3>
          <p>{member.role}</p>
        </li>
      ))}
    </ul>
    <div className="team-card-controls">
      <button type="button" aria-label="Previous team members" onClick={() => move(-1)}><ArrowLeft size={19}/></button>
      <span aria-live="polite" aria-atomic="true">{start + 1} – {start + size} of {count}</span>
      <button type="button" aria-label="Next team members" onClick={() => move(1)}><ArrowRight size={19}/></button>
    </div>
  </div>
 </section>
}
