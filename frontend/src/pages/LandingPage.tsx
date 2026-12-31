import { useState, useEffect } from "react";
import { ArrowUpRight, ArrowDown } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { SupervisorTeam } from "../components/LandingExperience";
import { LandingFlow, FlowMarquee } from "../components/LandingFlow";
import MonthlyWinner from "../components/MonthlyWinner";
import LandingLogin from "../components/LandingLogin";

import "./LandingPage.css";
export default function LandingPage(){
 const location = useLocation();
 const [login,setLogin]=useState(location.pathname === "/login");
 const {authenticated,isAdmin}=useAuth();
 const [showTop,setShowTop]=useState(false);
 useEffect(()=>{
  const update=()=>setShowTop(window.scrollY>window.innerHeight);
  window.addEventListener("scroll",update,{passive:true});update();
  return ()=>window.removeEventListener("scroll",update);
 },[]);
 useEffect(()=>{
  const elements=document.querySelectorAll('.reveal-section, .supervisor-intro');
  const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{entry.target.classList.toggle('is-visible',entry.isIntersecting)}),{threshold:0,rootMargin:'0px 0px -30px 0px'});
  elements.forEach(el=>observer.observe(el));return ()=>observer.disconnect();
 },[]);
 return <main className="tf-landing" onClick={(event)=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0) return;
  const anchor=(event.target as Element).closest('a[href^="#"]');
  const hash=anchor?.getAttribute('href');
  if(!hash) return;
  const target=document.getElementById(hash.slice(1));
  if(!target) return;
  event.preventDefault();
  target.classList.add('is-visible');
  // offsetTop is unaffected by the reveal animation's translate transform.
  let top=0;let node:HTMLElement|null=target;
  while(node){top+=node.offsetTop;node=node.offsetParent as HTMLElement|null;}
  window.history.pushState(null,'',hash);
  window.scrollTo({top:Math.max(0,top-48),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }}>
 <LandingFlow/>
 <nav className="landing-nav" aria-label="Main navigation"><a href="#top" className="landing-brand"><img src="/reboot-logo.png" alt="Reboot"/><span>TaskFlow<span className="brand-dot">.</span></span></a><div className="landing-nav-links"><a href="#explore">Monthly winner</a><a href="#creator">Meet the maker</a><a href="#team">Our team</a></div>{authenticated?<Link className="landing-small-cta" to={isAdmin?"/admin":"/dashboard"}>Your workspace <ArrowUpRight size={15}/></Link>:<button className="landing-small-cta" onClick={()=>setLogin(true)}>Log in <ArrowUpRight size={15}/></button>}</nav>
 <section className="landing-hero" id="top">
 <div className="hero-copy"><span className="landing-eyebrow"><span/>BUILT FOR THE REBOOT COMMUNITY</span><h1>Big ideas.<br/>Bold moves.<br/><em>Find your <span className="flow-word">flow.
 <svg viewBox="0 0 160 20" aria-hidden="true">
   <path d="M4 15 Q64 -1 156 6 Q99 7 61 16" />
 </svg></span></em></h1><p>Your people. Your projects. Your next big thing.<br/>Work through Reboot projects with support at every step.</p>
 <div className="hero-actions"><button className="landing-cta" onClick={()=>authenticated?window.location.assign(isAdmin?"/admin":"/dashboard"):setLogin(true)}>Let’s get building <ArrowUpRight size={20}/></button><a className="hero-scroll" href="#explore"><ArrowDown size={14}/> Take a look around</a></div></div>
 <figure className="hero-print">
   <img src="/team/reboot-group-01.webp" alt="Ten Reboot team members gathered around a sofa" width={1600} height={1201} fetchPriority="high"/>
 </figure>
 <figure className="hero-print">
   <img src="/team/reboot-group-02.webp" alt="Four Reboot team members standing together" width={1600} height={1201} fetchPriority="high"/>
 </figure>
 </section>
 <FlowMarquee/>
 <MonthlyWinner/>
 <section id="creator" className="maker reveal-section" aria-labelledby="maker-heading">
   <figure className="maker-photo">
     <img src="/reem-creator.png" alt="Reem Alhalwachi, creator of TaskFlow" loading="lazy"/>
     <svg className="maker-clip" viewBox="0 0 50 108" aria-hidden="true">
       <path d="M39 58V23C39 0 8 0 8 23V85C8 106 32 106 32 85V30C32 17 17 17 17 30V74"/>
     </svg>
     <svg className="maker-rays" viewBox="0 0 80 80" aria-hidden="true">
       <path d="M8 48 23 8 M25 59 65 24 M36 73 74 66"/>
     </svg>
     <figcaption>the human behind TaskFlow</figcaption>
   </figure>
   <div className="maker-letter">
     <span className="maker-label">02 / MEET THE MAKER</span>
     <h2 id="maker-heading">Hi, I’m Reem.<br/><em>I built this for us.</em></h2>
     <p>TaskFlow is my contribution to the Reboot community: a place to bring our projects, people, and progress together.</p>
     <p>From the little details to the bigger picture, I’m building a workspace that feels good to use and keeps getting better with the people using it.</p>
     <div className="maker-signature">Reem Alhalwachi
       <svg viewBox="0 0 68 65" aria-hidden="true">
         <path d="M31 57C23 44 -6 20 7 10C17 2 28 16 30 27C37 2 61 -1 62 15C64 29 42 47 26 59"/>
       </svg>
       <span>Creator of TaskFlow</span>
     </div>
   </div>
 </section>
 <SupervisorTeam/>
 <section className="landing-finale reveal-section" aria-labelledby="finale-title">
   <span className="landing-eyebrow">YOUR NEXT GREAT THING IS WAITING</span>
   <h2 id="finale-title">Ready. Set. <em>Flow.
     <svg viewBox="0 0 200 22" aria-hidden="true"><path d="M4 17 Q94 0 196 8 Q151 8 105 17"/></svg>
   </em></h2>
   <button className="landing-cta" onClick={()=>authenticated?window.location.assign(isAdmin?"/admin":"/dashboard"):setLogin(true)}>Enter your workspace <ArrowUpRight size={20}/></button>
   <svg className="finale-flight" viewBox="0 0 360 240" aria-hidden="true">
     <path className="flight-trail" d="M370 227C247 232 99 144 144 106C183 74 196 177 91 164C22 155 18 100 74 59"/>
     <g className="flight-plane">
       <path fill="#fff" d="M69 41L145 10L108 82L97 54Z"/>
       <path fill="#cfc3ff" d="M97 54L145 10L88 50L85 73L100 61"/>
     </g>
   </svg>
 </section>
 <footer className="landing-footer">
   <div className="footer-credit">
     <a href="#top" className="landing-brand" aria-label="TaskFlow, back to top">TaskFlow<span className="brand-dot">.</span></a>
     <span>Built by <a href="#creator">Reem</a>, for Reboot.</span>
   </div>
   <nav aria-label="Footer">
     <a href="#explore">Monthly winner</a>
     <a href="#creator">Meet the maker</a>
     <a href="#team">Our team</a>
   </nav>
   <span>© {new Date().getFullYear()} TaskFlow</span>
 </footer>
 {showTop&&!login&&<button className="landing-return-top" aria-label="Back to top" onClick={()=>window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}><ArrowDown size={18} style={{transform:'rotate(180deg)'}}/><span>Back to top</span></button>}
 <LandingLogin open={login} onClose={()=>setLogin(false)}/>
 </main>
}
