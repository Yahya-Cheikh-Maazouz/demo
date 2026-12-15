"use client";

import { Suspense, use, useEffect, useState } from "react";

const sessions = [
  { day: "Aujourd’hui · 14:30", title: "Priorités et intersections", meta: "Nadia Benali · Salle A · 8 / 12 inscrits" },
  { day: "Demain · 10:00", title: "Panneaux et signalisation", meta: "Youssef Amrani · Salle B · 5 / 10 inscrits" },
];

function Variant({ mode }: { mode: number }) {
  const row = (s: (typeof sessions)[number]) => <div className={mode === 1 ? "session editorial" : "session"} key={s.title}><span className="time">{s.day}</span><div><strong>{s.title}</strong><p>{s.meta}</p></div><button className="quiet">Détails</button></div>;
  return <main className={`mock mock-${mode}`}>
    <header><div><small>FORMATION THÉORIQUE</small><h1>Cours de code</h1><p>Séances en salle, inscriptions et émargements.</p></div><button className="primary">＋ Nouvelle séance</button></header>
    <section className="metrics"><div><span>À venir</span><b>4</b></div><div><span>Places réservées</span><b>18 <i>/ 32</i></b></div><div><span>À émarger</span><b>2</b></div></section>
    <div className="columns"><section className="sessions"><div className="section-title"><div><h2>Séances à venir</h2><p>Les prochaines séances programmées</p></div><button className="quiet">Tout voir →</button></div>{sessions.map(row)}
      <div className="past"><h2>Séances passées <span>12</span></h2><p>Consulter les feuilles d’émargement <b>⌄</b></p></div>
    </section><aside><h2>Nouvelle séance</h2><p>Planifier un cours de code en salle</p><label>Thème<select><option>Choisir un thème</option></select></label><label>Date<input placeholder="jj/mm/aaaa" /></label><div className="form-row"><label>Heure<input placeholder="09:00" /></label><label>Durée<select><option>1 h 30</option></select></label></div><label>Moniteur<select><option>Sélectionner un moniteur</option></select></label><button className="primary full">Créer la séance</button></aside></div>
  </main>;
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// The variant comes from ?v= (a request value): read inside <Suspense> so the route still prerenders.
export default function PrototypeCoursCode({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense>
      <Prototype searchParams={searchParams} />
    </Suspense>
  );
}

function Prototype({ searchParams }: { searchParams: SearchParams }) {
  const v = Number(use(searchParams).v);
  const [variant, setVariant] = useState(v >= 1 && v <= 3 ? v - 1 : 0);
  useEffect(() => { const handler = (e: KeyboardEvent) => { if (e.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === "ArrowRight") setVariant(v => (v + 1) % 3); if (e.key === "ArrowLeft") setVariant(v => (v + 2) % 3); if (["1", "2", "3"].includes(e.key)) setVariant(Number(e.key) - 1); }; window.addEventListener("keydown", handler); return () => window.removeEventListener("keydown", handler); }, []);
  useEffect(() => { const url = new URL(location.href); url.searchParams.set("v", String(variant + 1)); history.replaceState(null, "", url); }, [variant]);
  return <div className="prototype-page"><style>{`
    .prototype-page{min-height:100vh;background:#f3f5f8;padding:36px 28px 100px;color:#182230;font-family:Arial,sans-serif}.mock{max-width:1120px;margin:auto}.mock header{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}.mock small{font-size:11px;letter-spacing:.1em;color:#687385;font-weight:700}.mock h1{font-size:26px;margin:7px 0 4px;letter-spacing:-.03em}.mock header p,.mock p{color:#738094;font-size:13px;margin:5px 0}.primary{border:0;border-radius:8px;background:#245bce;color:white;padding:10px 14px;font-weight:700;font-size:13px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}.metrics>div{background:white;border:1px solid #e4e8ef;border-radius:10px;padding:12px 15px;display:grid;grid-template-columns:1fr auto;align-items:center}.metrics span{font-size:12px;color:#657186}.metrics b{grid-column:2;grid-row:1/3;font-size:21px}.metrics i{font-size:13px;font-style:normal;color:#8993a2}.columns{display:grid;grid-template-columns:1.65fr 1fr;gap:14px;align-items:start}.sessions,aside{background:white;border:1px solid #e4e8ef;border-radius:12px}.sessions{padding:16px}aside{padding:16px}.section-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:9px}.mock h2{font-size:15px;margin:0;font-weight:700}.section-title p{font-size:12px}.session{display:grid;grid-template-columns:140px 1fr auto;gap:12px;align-items:center;padding:12px 0;border-top:1px solid #edf0f4}.session strong{font-size:13px}.session p{font-size:11px;margin-top:4px}.time{font-size:11px;color:#59677c}.quiet{border:0;background:transparent;color:#315db2;font-size:12px;font-weight:600;padding:8px}.past{border-top:1px solid #e9edf2;margin-top:8px;padding-top:14px;display:flex;align-items:center;justify-content:space-between}.past h2 span{border-radius:20px;background:#eef2f8;padding:3px 7px;font-size:11px;margin-left:5px}.past p{font-size:11px}.past p b{margin-left:8px}aside>p{font-size:12px!important;margin:4px 0 14px!important}label{display:block;font-size:11px;font-weight:600;color:#48566a;margin:10px 0}input,select{display:block;box-sizing:border-box;width:100%;margin-top:5px;border:1px solid #dce2eb;border-radius:7px;padding:9px;background:#fff;color:#7c8796;font:12px Arial}.form-row{display:grid;grid-template-columns:1fr 1fr;gap:9px}.full{width:100%;margin-top:6px}.mock-1 .session{padding:16px 3px}.mock-1 .editorial{grid-template-columns:130px 1fr auto}.mock-1 .sessions,.mock-1 aside{border-radius:5px;box-shadow:0 3px 12px #1a294010}.mock-2 .columns{grid-template-columns:1fr 1fr}.mock-2 .metrics>div{border:0;border-left:3px solid #245bce;border-radius:4px}.mock-2 .sessions,.mock-2 aside{border-radius:8px}.proto-picker{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgba(10,10,10,.82);backdrop-filter:blur(12px) saturate(1.4);box-shadow:0 8px 24px #0004;font:13px/1 Arial,sans-serif;user-select:none}.proto-picker-highlight{position:absolute;top:4px;left:0;height:28px;border-radius:999px;background:#ffffff1f;transition:transform 250ms cubic-bezier(.23,1,.32,1),width 250ms cubic-bezier(.23,1,.32,1)}.proto-picker-item{position:relative;display:flex;align-items:center;height:28px;padding:0 12px;border:0;border-radius:999px;background:transparent;color:#ffffff8c;font:inherit;cursor:pointer}.proto-picker-item[data-active]{color:white}.proto-picker-item:focus-visible{outline:2px solid white}.proto-picker-divider{width:1px;height:16px;margin:0 4px;background:#ffffff1f}@media(max-width:760px){.prototype-page{padding:20px 14px 90px}.columns{grid-template-columns:1fr!important}.metrics{gap:6px}.metrics>div{padding:10px}.metrics span{font-size:10px}.session{grid-template-columns:1fr auto}.time{grid-column:1/-1}.mock header{align-items:flex-start}.mock header .primary{font-size:11px}.session p{line-height:1.4}}
  `}</style><Variant mode={variant} /><nav className="proto-picker" aria-label="Variantes"><span className="proto-picker-highlight" style={{width:variant===0?72:variant===1?98:88,transform:`translateX(${variant===0?0:variant===1?74:174}px)`}}/><button className="proto-picker-item" data-active={variant===0} aria-current={variant===0?"true":undefined} onClick={()=>setVariant(0)}>Compact</button><button className="proto-picker-item" data-active={variant===1} aria-current={variant===1?"true":undefined} onClick={()=>setVariant(1)}>Éditorial</button><button className="proto-picker-item" data-active={variant===2} aria-current={variant===2?"true":undefined} onClick={()=>setVariant(2)}>Équilibré</button></nav></div>;
}
