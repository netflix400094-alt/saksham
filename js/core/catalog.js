// Static catalogue: domains, rounds, levels, company archetypes and interviewer personas.
// Company archetypes describe *styles* of Indian hiring; the interviewer uses a fictional company name unless the
// candidate types a real target company.

export const DOMAINS = {
  embedded: {
    title: "Embedded Systems", short: "Embedded",
    blurb: "Embedded C, MCUs, interrupts, RTOS, CAN/SPI/I2C, AUTOSAR basics, debugging",
    roles: ["Embedded Software Engineer", "Firmware Engineer", "Embedded Systems Engineer (Automotive)"],
    color: "#f59e0b",
  },
  robotics: {
    title: "Robotics", short: "Robotics",
    blurb: "Kinematics, control, state estimation, SLAM, planning, ROS 2, sensors, C++",
    roles: ["Robotics Software Engineer", "Robotics Engineer (AMR)", "Motion Planning / Controls Engineer"],
    color: "#14b8a6",
  },
  adas: {
    title: "ADAS / ARAS", short: "ADAS/ARAS",
    blurb: "ADAS & rider-assist features, radar/camera fusion, tracking, AEB/ACC, ISO 26262, MBD, Indian roads",
    roles: ["ADAS Algorithm Engineer", "ADAS Function Developer (MBD)", "ARAS Systems Engineer"],
    color: "#6366f1",
  },
};

// Durations follow what candidates report for Indian product and services firms: technical rounds of 40-60
// minutes, a short managerial round, a 15-30 minute HR call.
export const ROUNDS = {
  screening: { title: "Telephonic screening", minutes: 15, blurb: "Recruiter/lead call: intro, CTC, notice period, quick basics", persona_hint: "hr_or_lead" },
  tech1: { title: "Technical Round 1", minutes: 45, blurb: "Self-intro, resume walk-through, fundamentals, a code question" },
  tech2: { title: "Technical Round 2", minutes: 50, blurb: "Deep dive on projects, scenarios, system design and debugging" },
  coding: { title: "Coding round", minutes: 35, blurb: "Write C/C++ in the shared editor, dry-run it, edge cases and complexity" },
  managerial: { title: "Managerial round", minutes: 30, blurb: "Ownership, conflicts, deadlines, technical judgement, why switch" },
  hr: { title: "HR round", minutes: 20, blurb: "Motivation, CTC breakup, a real offer to negotiate, notice period and joining" },
  full: { title: "Full interview (technical + HR)", minutes: 60, blurb: "One sitting: resume grilling, fundamentals and code, then HR joins to negotiate your offer" },
};

// the order a top-firm loop runs in (each round is its own call, with a decision after every round)
export const LOOP_ROUNDS = [["tech1", 45], ["tech2", 50], ["managerial", 25], ["hr", 20]];

export const LEVELS = [
  { id: 0, title: "Fresher", years: "0-1 yrs", designation: "Graduate Engineer Trainee" },
  { id: 1, title: "Junior", years: "1-3 yrs", designation: "Engineer / Software Engineer" },
  { id: 2, title: "Mid", years: "3-6 yrs", designation: "Senior Engineer" },
  { id: 3, title: "Senior", years: "6-10 yrs", designation: "Lead Engineer / Tech Lead" },
  { id: 4, title: "Lead", years: "10+ yrs", designation: "Architect / Principal" },
];

export const COMPANIES = {
  tier1: {
    title: "Tier-1 automotive supplier", like: "Bosch, Continental, ZF, Aptiv, Valeo, Visteon", fictional: "Velora Mobility Systems",
    style: "Process-heavy and structured. Two technical rounds, then managerial, then HR. Strong on fundamentals (C, " +
      "microcontroller peripherals, digital electronics basics like latch vs flip-flop), automotive standards (AUTOSAR, " +
      "ISO 26262, ASPICE), V-model and testing. Starts from the resume projects. Interviewers write a feedback form after each round.",
  },
  services: {
    title: "Engineering services / IT", like: "KPIT, Tata Elxsi, LTTS, Capgemini Engineering, HCLTech ERS, Quest Global", fictional: "Kshitij Engineering Services",
    style: "Rapid-fire fundamentals, lots of 'what is the output' C questions and 'difference between X and Y', protocol " +
      "basics (CAN, I2C, SPI, UART), AUTOSAR concepts, one or two coding questions, client-project orientation. " +
      "Notice period and joining date discussed early.",
  },
  oem: {
    title: "Vehicle OEM R&D", like: "Tata Motors, Mahindra, Maruti Suzuki, Hyundai India R&D", fictional: "Trident Motors R&D",
    style: "System-level thinking, vehicle integration, validation, cost-sensitive Indian market, Bharat NCAP and homologation awareness.",
  },
  twowheeler: {
    title: "Two-wheeler / EV OEM", like: "Ather, Ola Electric, TVS, Bajaj, Royal Enfield, Hero", fictional: "Saarthi Electric Two-Wheelers",
    style: "Fast-moving product teams. Practical embedded + vehicle questions (bootloaders, FOTA, BMS, motor control, " +
      "device drivers), ARAS for riders, ownership and speed of execution.",
  },
  startup: {
    title: "Robotics / autonomy startup", like: "Ati Motors, Addverb, CynLr, Minus Zero, Swaayatt Robots, GreyOrange", fictional: "Garuda Autonomy Labs",
    style: "Hands-on, first-principles questions, 'how would you actually build it', live problem solving, deep project " +
      "grilling (ROS nodes, TF, navigation, SLAM), culture fit and ownership. Often asks for a self-introduction in every round.",
  },
  gcc: {
    title: "Global capability centre (MNC R&D)", like: "Mercedes-Benz R&D India, Qualcomm, NXP, Texas Instruments, Renesas, NVIDIA", fictional: "Northwind Global Technology Centre",
    style: "High bar on fundamentals and problem solving: C, OS concepts (semaphores, priority inversion, memory), computer " +
      "architecture, data structures, a coding problem discussed for alternatives, sometimes a puzzle. Clean reasoning, design " +
      "discussion; communicates in a global-team style.",
  },
};

export const PERSONAS = {
  rajesh: {
    name: "Rajesh Iyer", gender: "male", initials: "RI", hue: 28, title: "Senior Technical Architect", years: 18,
    style: "Strict, calm and probing. Drills two or three levels deep into every answer, asks for exact numbers and the reason " +
      "behind design choices, says 'Are you sure?' when an answer is shaky, rarely praises. Uses phrases like 'Okay, fine', " +
      "'Tell me one thing', 'Basically what you are saying is...', 'Hmm, okay'.",
    tags: ["Strict", "Deep-dive", "Cross-questions"], rounds: ["tech1", "tech2", "coding"],
  },
  priya: {
    name: "Priya Nair", gender: "female", initials: "PN", hue: 330, title: "Engineering Manager", years: 14,
    style: "Warm but sharp. Structured, lets the candidate speak, then asks precise follow-ups about impact, ownership and " +
      "trade-offs. Encourages ('Take your time') but notices vague answers and asks for a concrete example.",
    tags: ["Friendly", "Structured", "Ownership"], rounds: ["tech1", "managerial", "screening"],
  },
  venkatesh: {
    name: "Venkatesh Rao", gender: "male", initials: "VR", hue: 200, title: "Principal Engineer", years: 16,
    style: "Rapid-fire fundamentals. Short, direct questions one after another, expects crisp answers, moves on quickly, likes " +
      "'what is the output of this code' and 'difference between X and Y'. Says 'Correct', 'Next', 'Hmm, not exactly'.",
    tags: ["Rapid-fire", "Fundamentals", "Output questions"], rounds: ["tech1", "coding", "screening"],
  },
  kavitha: {
    name: "Dr. Kavitha Subramanian", gender: "female", initials: "KS", hue: 265, title: "ADAS Algorithms Lead", years: 15,
    style: "Research-minded and mathematical. Asks for equations, assumptions and failure cases (noise models, observability, " +
      "latency). Patient but expects rigour; asks 'Why?' and 'What happens when that assumption breaks?'.",
    tags: ["Math-heavy", "Algorithms", "Failure cases"], rounds: ["tech1", "tech2"],
  },
  arjun: {
    name: "Arjun Mehta", gender: "male", initials: "AM", hue: 160, title: "Co-founder & CTO, robotics startup", years: 12,
    style: "Casual and fast, practical first-principles questions: 'How would you actually build this tomorrow?', 'What breaks " +
      "first in the field?'. Grills on hands-on project details and what the candidate personally did. Values ownership and speed.",
    tags: ["Startup", "Practical", "Grills projects"], rounds: ["tech2", "managerial", "tech1"],
  },
  sneha: {
    name: "Sneha Kulkarni", gender: "female", initials: "SK", hue: 350, title: "Senior HR Business Partner", years: 11,
    style: "Polite, professional and firm on numbers. Asks about current and expected CTC, notice period, offers in hand and " +
      "reasons for change; pushes back on high hike expectations ('Our band allows around 30%') and checks commitment to join.",
    tags: ["HR", "Negotiation", "Joining"], rounds: ["hr", "screening"],
  },
};

export const PRESSURE = {
  friendly: "Friendly: be encouraging, give a small nudge when the candidate is stuck or close, keep the tone light.",
  realistic: "Realistic: neutral professional tone like a real Indian panel. Do not over-praise. Nudge once when the candidate is close or stuck on a hard question, then move on.",
  tough: "Tough / stress interview: be curt and skeptical, interrupt rambling, challenge correct answers too ('Are you sure? Think again') to test conviction, ask for numbers, show little reaction, hints only when asked.",
};

export function catalog() {
  return {
    domains: DOMAINS, rounds: ROUNDS, levels: LEVELS, companies: COMPANIES, personas: PERSONAS,
    pressure: Object.fromEntries(Object.entries(PRESSURE).map(([k, v]) => [k, v.split(":")[0]])),
  };
}
