import rebootPhoto from "../reboot.JPG";
import { useState, useRef } from "react";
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
export function ProjectExperience(){
 return <figure className="reboot-hero-photo">
 <div className="reboot-photo-halo" aria-hidden="true"/>
 <span className="reboot-photo-symbol photo-code" aria-hidden="true">{'</>'}</span>
 <div className="reboot-photo-frame"><img src={rebootPhoto} alt="Reboot community members working together around a laptop" fetchPriority="high"/></div>
 <figcaption><span>REBOOT × TASKFLOW</span><strong>Learning happens together.</strong></figcaption>
 <svg className="reboot-photo-symbol photo-star" viewBox="0 0 72 72" aria-hidden="true">
   <path d="M5 38 Q30 36 33 6 Q34 35 58 37 Q36 39 32 65 Q30 42 5 38Z M57 5 L56 22 M49 14 L65 13"/>
 </svg>
 </figure>
}
export function SupervisorTeam(){
 const [selected,setSelected]=useState(0);
 const touch = useRef<{x:number; y:number} | null>(null);
 const count = landingTeam.length;
 const person = landingTeam[selected];
 const [first, ...last] = person.name.split(" ");
 const move = (step:number) => setSelected(index => (index + step + count) % count);
 return <section id="team" className="team-showcase" aria-labelledby="team-title">
  <header className="team-showcase-heading"><span className="landing-eyebrow">03 / THE PEOPLE BEHIND THE PROGRESS</span><h2 id="team-title">Big on ideas.<br/><em>Bigger on <span className="team-people">people.
    <svg viewBox="0 0 200 22" aria-hidden="true"><path d="M4 17 Q94 0 196 8 Q151 8 105 17"/></svg>
  </span></em></h2><p>No one builds alone. Meet the supervisors and tech team helping the Reboot community find its next step.</p></header>
  <div className="team-group-portraits" aria-label="Reboot team group portraits">
   <figure><img src="/team/reboot-group-01.webp" alt="Ten Reboot team members posing together around a sofa" width={1600} height={1201} loading="lazy" decoding="async"/></figure>
   <figure><img src="/team/reboot-group-02.webp" alt="Four Reboot team members standing together for a group portrait" width={1600} height={1201} loading="lazy" decoding="async"/></figure>
  </div>
  <div className="team-reel" role="group" aria-label="Team film reel"
    onKeyDown={event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    }}>
    <div className="reel-copy">
      <div aria-live="polite" aria-atomic="true">
        <small>REBOOT　/　FRAME {String(selected+1).padStart(2,"0")} OF {count}</small>
        <h3>{first} <span>{last.join(" ")}.</span></h3>
        <p>{person.role}</p>
      </div>
      <div className="reel-controls">
        <button type="button" aria-label="Previous team member" onClick={()=>move(-1)}><ArrowLeft size={21}/></button>
        <button type="button" aria-label="Next team member" onClick={()=>move(1)}><ArrowRight size={21}/></button>
      </div>
    </div>
    <div className="reel-strip"
      onTouchStart={event=>{
        const point = event.touches[0];
        touch.current = event.touches.length === 1 ? {x:point.clientX,y:point.clientY} : null;
      }}
      onTouchEnd={event=>{
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const point = event.changedTouches[0];
        const dx = point.clientX - start.x;
        if (Math.abs(dx)>40 && Math.abs(dx)>Math.abs(point.clientY-start.y)) {
          move(dx<0 ? 1 : -1);
        }
      }}>
      <div className="reel-window">
        {[-1,0,1,2,3,4].map(offset=>{
          const member = landingTeam[(selected+offset+count)%count];
          return <button type="button" key={member.username} aria-label={member.name}
            aria-pressed={offset===0} tabIndex={-1} aria-hidden={offset<0 || offset===4}
            style={{transform: `translateX(${offset*100}%)`}}
            onClick={()=>move(offset)}>
            <img src={member.photo} alt="" draggable={false} loading="lazy"/>
          </button>;
        })}
      </div>
      <span aria-hidden="true">pick a frame ↗</span>
    </div>
  </div>
 </section>
}
