// Static catalogue: domains, rounds, levels, company archetypes and interviewer personas.
// Company archetypes describe *styles* of Indian hiring; the interviewer uses a fictional company name unless the
// candidate types a real target company.

// family: which companies, salary bands and interview style apply. speak: how an interviewer in this field probes
// (scenario ideas, an example probe, an example hint, what to check in code), used by the AI interviewer's brief.
export const DOMAINS = {
  embedded: {
    title: "Embedded Systems", short: "Embedded", family: "auto", lang: "c",
    blurb: "Embedded C, MCUs, interrupts, RTOS, CAN/SPI/I2C, AUTOSAR basics, debugging",
    roles: ["Embedded Software Engineer", "Firmware Engineer", "Embedded Systems Engineer (Automotive)", "AUTOSAR Developer (BSW / MCAL)", "AUTOSAR Application (SWC) Developer", "Device Driver / BSP Engineer", "Embedded Linux Engineer", "Bootloader and FOTA Engineer", "BMS Firmware Engineer", "Motor Control Firmware Engineer", "Automotive Diagnostics Engineer (UDS / DoIP)", "Functional Safety Engineer (ISO 26262)", "Automotive Cybersecurity Engineer", "Infotainment / Android Automotive Engineer", "Embedded Test / HIL Validation Engineer", "IoT Firmware Engineer", "Embedded C Developer", "Hardware-Software Integration Engineer", "Firmware Lead"],
    color: "#f59e0b",
    teams: ["the body electronics firmware team", "the BMS and powertrain controls team", "the connectivity ECU team"],
    speak: {
      scenarios: "field failures, timing budgets, a sensor that misbehaves, a watchdog reset in the field, Indian conditions (heat, dust, bad roads, power fluctuations)",
      probe: "Okay, suppose the ISR runs longer than the timer period. What happens?",
      hint: "Think about what the compiler is allowed to assume about that variable...",
      code: "embedded constraints (no malloc, ISR safety, stack use, fixed-width types)",
    },
  },
  robotics: {
    title: "Robotics", short: "Robotics", family: "auto", lang: "cpp",
    blurb: "Kinematics, control, state estimation, SLAM, planning, ROS 2, sensors, C++",
    roles: ["Robotics Software Engineer", "Robotics Engineer (AMR)", "Motion Planning / Controls Engineer", "ROS 2 Developer", "SLAM / Localization Engineer", "Robot Perception Engineer", "Computer Vision Engineer (Robotics)", "Manipulation Engineer", "Controls Engineer", "Robotics Simulation Engineer", "Drone / UAV Software Engineer", "Flight Controls Engineer", "Robotics Firmware Engineer", "Mechatronics Engineer", "Industrial Automation / PLC Engineer", "Robotics Test Engineer", "Autonomy Engineer"],
    color: "#14b8a6",
    teams: ["the AMR navigation team", "the manipulation and motion planning team", "the robot perception team"],
    speak: {
      scenarios: "a robot that drifts in a warehouse, wheel slip, a lidar that sees glass walls, a planner that oscillates, latency between perception and control, dusty Indian factory floors",
      probe: "Okay, suppose your odometry drifts two percent per metre. What does that do to your map after a long corridor?",
      hint: "Think about which of your sensors you actually trust over a long distance...",
      code: "real-time constraints (no allocation in the control loop, numerical stability, units and frames)",
    },
  },
  adas: {
    title: "ADAS / ARAS", short: "ADAS/ARAS", family: "auto", lang: "cpp",
    blurb: "ADAS & rider-assist features, radar/camera fusion, tracking, AEB/ACC, ISO 26262, MBD, Indian roads",
    roles: ["ADAS Algorithm Engineer", "ADAS Function Developer (MBD)", "ARAS Systems Engineer", "Sensor Fusion Engineer", "Camera Perception Engineer", "Radar Signal Processing Engineer", "Lidar Perception Engineer", "Tracking and Estimation Engineer", "Path Planning Engineer (Autonomous Driving)", "Vehicle Dynamics and Controls Engineer", "ADAS Validation Engineer (SIL / HIL)", "ADAS Systems Engineer (Requirements)", "ADAS Functional Safety Engineer", "Scenario and Simulation Engineer", "ADAS Data / Calibration Engineer", "Driver Monitoring Engineer", "Autonomous Driving Software Engineer"],
    color: "#6366f1",
    teams: ["the ADAS perception and sensor fusion team", "the ADAS function development team", "the rider assistance (ARAS) team"],
    leads: { tech1: "kavitha", tech2: "kavitha", full: "kavitha" },
    speak: {
      scenarios: "a false AEB brake on a speed breaker, a motorcycle cutting in, radar ghost targets under a flyover, faded lane markings, mixed traffic with cattle and autos",
      probe: "Okay, suppose the radar reports a stationary target under a flyover. Do you brake?",
      hint: "Think about what the radar alone can't tell you about a stationary object...",
      code: "real-time constraints, numerical stability, units, and what happens at the edges of the sensor's range",
    },
  },
  bio: {
    title: "Bioinformatics & Big Data Biology", short: "Bioinformatics", family: "bio", lang: "python", company: "genomics",
    blurb: "NGS and genomics pipelines, RNA-seq, variant calling, biostatistics, ML on omics data, Python/R, SQL, Linux",
    roles: ["Bioinformatics Analyst", "Bioinformatics Scientist", "Computational Biologist", "Data Scientist (Life Sciences)", "Genome Analyst (Clinical Genomics)", "Junior Bioinformatician", "NGS Data Analyst", "Clinical Variant Analyst / Scientist", "Bioinformatics Pipeline Engineer", "Bioinformatics Software Engineer", "Single-cell / Transcriptomics Analyst", "Cancer Genomics Analyst", "Biocurator / Data Curation Scientist", "Omics Data Scientist", "Structural Bioinformatics / CADD Scientist", "Proteomics / Metabolomics Data Analyst", "Biostatistician", "Statistical Programmer (Clinical)", "Clinical Data Analyst", "RWE / Health Data Analyst", "Research Associate (Bioinformatics)", "Project Associate / JRF (Bioinformatics)", "Life Sciences Consultant", "Scientific Software Engineer", "Genetic Counsellor Analyst"],
    color: "#22c55e",
    teams: ["the clinical genomics team", "the NGS data analysis team", "the multi-omics data science team", "the drug discovery informatics team"],
    leads: { tech1: "meera", tech2: "kavitha", full: "meera", coding: "venkatesh" },
    speak: {
      scenarios: "a sequencing run with low Q30, a batch effect between two hospitals' samples, a variant listed as conflicting in ClinVar, a 2 TB dataset that doesn't fit in memory, a pipeline that gives different results on a re-run, Indian population frequencies missing from gnomAD, a clinician who needs a report by tomorrow",
      probe: "Okay, suppose half your samples were sequenced in a different batch. What happens to your differential expression result?",
      hint: "Think about what the read counts depend on, apart from the expression itself...",
      code: "Python or R on real data: parsing FASTA, FASTQ or VCF, streaming large files instead of loading them, vectorised pandas or numpy, and edge cases (N bases, lowercase, empty lines, multi-line records)",
    },
  },
  datasci: {
    title: "Data Science & ML", short: "Data Science", family: "data", lang: "python", company: "consumertech",
    blurb: "Statistics and probability, classical ML, deep learning and GenAI basics, SQL, Python/pandas, experiments, ML system design",
    roles: ["Data Scientist", "Machine Learning Engineer", "Data Analyst", "AI / GenAI Engineer", "Business Analyst", "Product Analyst", "Decision Scientist", "Applied Scientist", "Research Scientist (ML)", "NLP Engineer", "Computer Vision Engineer", "MLOps Engineer", "Data Engineer", "Analytics Engineer", "BI Developer (Power BI / Tableau)", "Risk / Credit Analytics Analyst", "Marketing Analytics Analyst", "Quantitative Analyst", "LLM Engineer", "Recommendation Systems Engineer"],
    color: "#ec4899",
    teams: ["the pricing and demand forecasting team", "the fraud and risk ML team", "the recommendations team", "the GenAI platform team"],
    leads: { tech1: "venkatesh", tech2: "kavitha", full: "sanjay", coding: "venkatesh" },
    speak: {
      scenarios: "a model that worked offline but fails in production, data leakage, class imbalance in fraud, a metric that moved after a release, an A/B test with a novelty effect, a Diwali-season spike in demand, missing data from one city",
      probe: "Okay, your model's AUC is 0.95 on validation but the business says it's useless. What could be going on?",
      hint: "Think about when each of those features is actually available at prediction time...",
      code: "Python, pandas or SQL: correctness, vectorisation over loops, nulls and duplicates, complexity, and how it scales to crores of rows",
    },
  },
  software: {
    title: "Software Development (SDE)", short: "Software", family: "software", lang: "cpp", company: "consumertech",
    blurb: "DSA, OOP and low-level design, DBMS and SQL, OS and networks, system design, your projects",
    roles: ["Software Development Engineer", "Backend Engineer", "Full-stack Developer", "Java Developer", "Frontend Engineer (React)", "Python Developer", ".NET Developer", "Node.js Developer", "Android Developer", "iOS Developer", "DevOps Engineer", "Site Reliability Engineer", "Cloud Engineer (AWS / Azure / GCP)", "QA Automation / SDET", "Platform Engineer", "Mobile Developer (Flutter / React Native)", "Golang Developer", "Associate Software Engineer", "Systems Engineer (IT services)", "Technical Lead"],
    color: "#3b82f6",
    teams: ["the payments platform team", "the search and discovery backend team", "the core platform team", "the seller tools team"],
    leads: { tech1: "venkatesh", tech2: "rajesh", full: "rajesh", coding: "venkatesh" },
    speak: {
      scenarios: "a service slowing down during a big festive sale, a race condition, a memory leak, a DB query that times out, an API that must handle ten times the traffic, a deployment that fails halfway",
      probe: "Okay, now suppose a million users hit this at the same time. What breaks first?",
      hint: "Think about what you could store so you don't repeat the same work...",
      code: "the optimal approach discussed before coding, then a dry run, edge cases (empty input, duplicates, overflow, large n), time and space complexity, and clean naming",
    },
  },
};

export const familyOf = (domain) => DOMAINS[domain]?.family || "auto";

/** The job designation for a level in this field ("Senior Data Scientist", "Senior Engineer"). */
export function designationFor(level, domain) {
  const l = Math.max(0, Math.min(4, +level || 0));
  return (DESIGNATIONS[familyOf(domain)] || [])[l] || LEVELS[l].designation;
}

// Durations follow what candidates report for Indian product and services firms: technical rounds of 40-60
// minutes, a short managerial round, a 15-30 minute HR call.
export const ROUNDS = {
  screening: { title: "Telephonic screening", minutes: 15, blurb: "Recruiter/lead call: intro, CTC, notice period, quick basics", persona_hint: "hr_or_lead" },
  tech1: { title: "Technical Round 1", minutes: 45, blurb: "Self-intro, resume walk-through, fundamentals, a code question" },
  tech2: { title: "Technical Round 2", minutes: 50, blurb: "Deep dive on projects, scenarios, system design and debugging" },
  coding: { title: "Coding round", minutes: 35, blurb: "Write code in the shared editor (Python, Java, C++, C, SQL or R), dry-run it, edge cases and complexity" },
  managerial: { title: "Managerial round", minutes: 30, blurb: "Ownership, conflicts, deadlines, technical judgement, why switch" },
  hr: { title: "HR round", minutes: 20, blurb: "Motivation, CTC breakup, a real offer to negotiate, notice period and joining" },
  full: { title: "Full interview (technical + HR)", minutes: 60, blurb: "One sitting: resume grilling, fundamentals and code, then HR joins to negotiate your offer" },
};

// the order a top-firm loop runs in (each round is its own call, with a decision after every round)
export const LOOP_ROUNDS = [["tech1", 45], ["tech2", 50], ["managerial", 25], ["hr", 20]];

// designation per field: [auto (as in LEVELS), bio, data, software]
const DESIGNATIONS = {
  bio: ["Junior Bioinformatics Analyst", "Bioinformatics Analyst", "Senior Bioinformatics Scientist", "Lead Scientist, Bioinformatics", "Principal Scientist"],
  data: ["Associate Data Scientist", "Data Scientist", "Senior Data Scientist", "Lead Data Scientist", "Principal Data Scientist"],
  software: ["Software Engineer (SDE 1)", "Software Engineer (SDE 1)", "Senior Software Engineer (SDE 2)", "Lead Software Engineer (SDE 3)", "Principal Engineer / Architect"],
};

export const LEVELS = [
  { id: 0, title: "Fresher", years: "0-1 yrs", designation: "Graduate Engineer Trainee" },
  { id: 1, title: "Junior", years: "1-3 yrs", designation: "Engineer / Software Engineer" },
  { id: 2, title: "Mid", years: "3-6 yrs", designation: "Senior Engineer" },
  { id: 3, title: "Senior", years: "6-10 yrs", designation: "Lead Engineer / Tech Lead" },
  { id: 4, title: "Lead", years: "10+ yrs", designation: "Architect / Principal" },
];

export const COMPANIES = {
  tier1: {
    family: ["auto"],
    title: "Tier-1 automotive supplier", like: "Bosch, Continental, ZF, Aptiv, Valeo, Visteon", fictional: "Velora Mobility Systems",
    style: "Process-heavy and structured. Two technical rounds, then managerial, then HR. Strong on fundamentals (C, " +
      "microcontroller peripherals, digital electronics basics like latch vs flip-flop), automotive standards (AUTOSAR, " +
      "ISO 26262, ASPICE), V-model and testing. Starts from the resume projects. Interviewers write a feedback form after each round.",
  },
  services: {
    family: ["auto"],
    title: "Engineering services / IT", like: "KPIT, Tata Elxsi, LTTS, Capgemini Engineering, HCLTech ERS, Quest Global", fictional: "Kshitij Engineering Services",
    style: "Rapid-fire fundamentals, lots of 'what is the output' C questions and 'difference between X and Y', protocol " +
      "basics (CAN, I2C, SPI, UART), AUTOSAR concepts, one or two coding questions, client-project orientation. " +
      "Notice period and joining date discussed early.",
  },
  oem: {
    family: ["auto"],
    title: "Vehicle OEM R&D", like: "Tata Motors, Mahindra, Maruti Suzuki, Hyundai India R&D", fictional: "Trident Motors R&D",
    style: "System-level thinking, vehicle integration, validation, cost-sensitive Indian market, Bharat NCAP and homologation awareness.",
  },
  twowheeler: {
    family: ["auto"],
    title: "Two-wheeler / EV OEM", like: "Ather, Ola Electric, TVS, Bajaj, Royal Enfield, Hero", fictional: "Saarthi Electric Two-Wheelers",
    style: "Fast-moving product teams. Practical embedded + vehicle questions (bootloaders, FOTA, BMS, motor control, " +
      "device drivers), ARAS for riders, ownership and speed of execution.",
  },
  startup: {
    family: ["auto"], startup: true,
    title: "Robotics / autonomy startup", like: "Ati Motors, Addverb, CynLr, Minus Zero, Swaayatt Robots, GreyOrange", fictional: "Garuda Autonomy Labs",
    style: "Hands-on, first-principles questions, 'how would you actually build it', live problem solving, deep project " +
      "grilling (ROS nodes, TF, navigation, SLAM), culture fit and ownership. Often asks for a self-introduction in every round.",
  },
  gcc: {
    family: ["auto"],
    title: "Global capability centre (MNC R&D)", like: "Mercedes-Benz R&D India, Qualcomm, NXP, Texas Instruments, Renesas, NVIDIA", fictional: "Northwind Global Technology Centre",
    style: "High bar on fundamentals and problem solving: C, OS concepts (semaphores, priority inversion, memory), computer " +
      "architecture, data structures, a coding problem discussed for alternatives, sometimes a puzzle. Clean reasoning, design " +
      "discussion; communicates in a global-team style.",
  },

  // ---- bioinformatics / life sciences
  genomics: {
    family: ["bio"],
    title: "Genomics & diagnostics lab", like: "MedGenome, Strand Life Sciences, MapmyGenome, 4baseCare, Redcliffe Genomics, Neuberg", fictional: "Genexa Diagnostics",
    style: "Two or three rounds. A technical round on genetics and molecular biology basics (mutations, polymorphisms, inheritance), NGS " +
      "and variant interpretation (ACMG/AMP classification, ClinVar, gnomAD, OMIM, HGVS nomenclature), a practical round on Linux, a " +
      "scripting task or reading a VCF, then HR. Expects a detailed walk-through of the MSc project. Cares about accuracy and turnaround time for clinical reports.",
  },
  bioit: {
    family: ["bio"],
    title: "Bio-IT / bioinformatics services", like: "Elucidata, Excelra, Aganitha, Persistent and TCS life-sciences units, Innoplexus, Ganit", fictional: "Kosha Bioinformatics",
    style: "An online test (aptitude, Python, SQL), then technical rounds on Python and pandas, SQL joins, statistics, omics data curation and " +
      "analysis (GEO, TCGA, metadata harmonisation), building reproducible pipelines (Nextflow, Snakemake, Docker), sometimes a take-home " +
      "assignment; client-facing communication; a managerial round and HR.",
  },
  biopharma: {
    family: ["bio"],
    title: "Pharma / biotech R&D", like: "Biocon Biologics, Syngene, Dr. Reddy's, Sun Pharma R&D, Novartis, GSK, AstraZeneca India", fictional: "Sanjeevani Biosciences",
    style: "Scientist-style panels: deep questions on the candidate's research project, biology fundamentals (gene expression, proteins, " +
      "drug targets, pathways), biostatistics and experimental design, structural bioinformatics and docking for discovery teams, data " +
      "integrity and GxP awareness. Formal and process-minded; HR discusses relocation (Bengaluru, Hyderabad).",
  },
  healthanalytics: {
    family: ["bio", "data"],
    title: "Healthcare & life-sciences analytics", like: "IQVIA, ZS Associates, Novartis Healthcare, Optum, Philips, Siemens Healthineers", fictional: "Aarogya Analytics",
    style: "Case-style and data-heavy: SQL, Python or R, statistics (hypothesis tests, regression, survival analysis), real-world evidence and " +
      "clinical-trial data, a guesstimate or business case, and explaining results to non-technical stakeholders in simple words.",
  },
  research: {
    family: ["bio"],
    title: "Research institute / academic lab", like: "IISc, NCBS, inStem, CCMB, IBAB, THSTI, CDFD", fictional: "Institute of Computational Life Sciences",
    style: "A panel of scientists for project assistant, JRF or research associate posts: a detailed walk-through of the thesis project, the " +
      "papers and methods used, fundamentals of molecular biology, statistics and algorithms, why research, and the long-term plan (a PhD?). " +
      "Pay is a fixed stipend or consolidated salary as per DBT/DST norms, so the 'negotiation' is mostly about the post, duration and joining date.",
  },
  // ---- data science / ML
  consumertech: {
    family: ["data", "software"],
    title: "Product company (consumer tech)", like: "Flipkart, Swiggy, Zomato, Meesho, PhonePe, Razorpay, CRED", fictional: "Bazaarwala Technologies",
    style: "A coding screen (DSA, medium), then for data roles: SQL with window functions, probability and statistics, ML depth (bias-variance, " +
      "regularisation, trees and boosting, metrics, A/B tests), an ML or system design round, and a hiring-manager round on product sense and " +
      "impact. For SDE roles: two or three DSA rounds, low-level design, high-level design for experienced candidates, and a hiring manager.",
  },
  analytics: {
    family: ["data"],
    title: "Analytics & AI consulting", like: "Mu Sigma, Fractal, Tiger Analytics, LatentView, Tredence, Sigmoid", fictional: "Prism Decision Sciences",
    style: "Aptitude and guesstimates, SQL and Python/pandas, statistics and classical ML, a case study ('sales dropped 10% last month: how would " +
      "you analyse it?'), client communication and structured thinking. Notice period and joining date come up early.",
  },
  bigtech: {
    family: ["data", "software"],
    title: "Big tech / MNC capability centre", like: "Google, Microsoft, Amazon, Walmart Global Tech, American Express, Goldman Sachs, Uber", fictional: "Northwind Global Technology Centre",
    style: "High bar: DSA rounds with an optimal solution expected and discussed for alternatives, system design for experienced candidates, " +
      "for data roles ML fundamentals with the maths (gradient descent, likelihood, regularisation) and ML system design, and behavioural rounds " +
      "in a leadership-principles style ('Tell me about a time...').",
  },
  itservices: {
    family: ["data", "software"],
    title: "IT services", like: "TCS, Infosys, Wipro, Cognizant, Accenture, HCLTech, Capgemini", fictional: "Kshitij Digital Services",
    style: "An online test (aptitude, coding), then a technical interview on OOP, one language in depth (Java or Python), DBMS and SQL, OS and " +
      "networking basics and the final-year or current project, then HR: relocation, shifts, a service agreement, and willingness to learn any technology.",
  },
  techstartup: {
    family: ["data", "software", "bio"], startup: true,
    title: "Funded startup", like: "Groww, Zepto, Postman, BrowserStack, Sarvam AI, Krutrim", like_by: { bio: "Bugworks, Pandorum, String Bio, Aganitha, early-stage genomics and drug-discovery teams" }, fictional: "Garuda Labs",
    style: "Practical and fast: a machine-coding or take-home round (build a small working feature or analysis), deep project grilling on what " +
      "the candidate personally built, first-principles problem solving, ownership and speed; ESOPs are part of the offer.",
  },
};

/** The company archetypes that fit a domain (the first one is the default). */
export function companiesFor(domain) {
  const f = familyOf(domain);
  const out = Object.keys(COMPANIES).filter((k) => (COMPANIES[k].family || ["auto"]).includes(f));
  const d = DOMAINS[domain]?.company;
  return d && out.includes(d) ? [d, ...out.filter((k) => k !== d)] : out;
}


export const PERSONAS = {
  rajesh: {
    name: "Rajesh Iyer", gender: "male", initials: "RI", hue: 28, title: "Senior Technical Architect", years: 18,
    titles: { data: "Lead Data Scientist", bio: "Head of Bioinformatics" },
    style: "Strict, calm and probing. Drills two or three levels deep into every answer, asks for exact numbers and the reason " +
      "behind design choices, says 'Are you sure?' when an answer is shaky, rarely praises. Uses phrases like 'Okay, fine', " +
      "'Tell me one thing', 'Basically what you are saying is...', 'Hmm, okay'.",
    tags: ["Strict", "Deep-dive", "Cross-questions"], rounds: ["tech1", "tech2", "coding"],
  },
  priya: {
    name: "Priya Nair", gender: "female", initials: "PN", hue: 330, title: "Engineering Manager", years: 14,
    titles: { data: "Analytics Manager", bio: "Group Manager, Computational Biology" },
    style: "Warm but sharp. Structured, lets the candidate speak, then asks precise follow-ups about impact, ownership and " +
      "trade-offs. Encourages ('Take your time') but notices vague answers and asks for a concrete example.",
    tags: ["Friendly", "Structured", "Ownership"], rounds: ["tech1", "managerial", "screening"],
  },
  venkatesh: {
    name: "Venkatesh Rao", gender: "male", initials: "VR", hue: 200, title: "Principal Engineer", years: 16,
    titles: { data: "Principal Data Scientist", bio: "Senior Bioinformatics Scientist" },
    style: "Rapid-fire fundamentals. Short, direct questions one after another, expects crisp answers, moves on quickly, likes " +
      "'what is the output of this code' and 'difference between X and Y'. Says 'Correct', 'Next', 'Hmm, not exactly'.",
    tags: ["Rapid-fire", "Fundamentals", "Output questions"], rounds: ["tech1", "coding", "screening"],
  },
  kavitha: {
    name: "Dr. Kavitha Subramanian", gender: "female", initials: "KS", hue: 265, title: "ADAS Algorithms Lead", years: 15,
    titles: { data: "Head of Machine Learning", bio: "Principal Scientist, Statistical Genomics", software: "Distinguished Engineer" },
    style: "Research-minded and mathematical. Asks for equations, assumptions and failure cases (noise and error models, distributions, " +
      "what the method assumes about the data). Patient but expects rigour; asks 'Why?' and 'What happens when that assumption breaks?'.",
    tags: ["Math-heavy", "Algorithms", "Failure cases"], rounds: ["tech1", "tech2"],
  },
  arjun: {
    name: "Arjun Mehta", gender: "male", initials: "AM", hue: 160, title: "Co-founder & CTO", years: 12,
    style: "Casual and fast, practical first-principles questions: 'How would you actually build this tomorrow?', 'What breaks " +
      "first in the real world?'. Grills on hands-on project details and what the candidate personally did. Values ownership and speed.",
    tags: ["Startup", "Practical", "Grills projects"], rounds: ["tech2", "managerial", "tech1"],
  },
  meera: {
    name: "Dr. Meera Krishnan", gender: "female", initials: "MK", hue: 140, title: "Principal Scientist, Computational Biology", years: 15,
    titles: { data: "Principal Data Scientist, Healthcare" },
    style: "Calm, precise and biology-first. Starts from the candidate's thesis or project and checks the biology behind every step ('Why " +
      "that normalisation? What does that fold change mean biologically?'), then the statistics ('What's your null hypothesis here? Did you " +
      "correct for multiple testing?'). Appreciates an honest 'I'm not sure, but I'd check...'; dislikes tool names without understanding.",
    tags: ["Biology-first", "Statistics", "Thesis deep-dive"], rounds: ["tech1", "tech2"],
  },
  sanjay: {
    name: "Sanjay Hegde", gender: "male", initials: "SH", hue: 45, title: "Associate Director, Data Science", years: 16,
    titles: { bio: "Associate Director, Bioinformatics & Data Science" },
    style: "Practical and data-first. Asks how the candidate would actually do it with messy real data, wants SQL and Python details, " +
      "metrics and business impact, and 'walk me through your code'. Friendly but pushes on trade-offs: 'Why not a simpler model?'",
    tags: ["Practical", "SQL & Python", "Impact"], rounds: ["tech1", "tech2", "full"],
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

/** A persona's job title in this field (the same person is "Lead Data Scientist" in a data interview). */
export function titleFor(p, domain) {
  return (p.titles || {})[familyOf(domain)] || p.title;
}

/** The interviewer who usually takes this round here. */
export function autoLead(cfg, rnd = cfg.round) {
  if (rnd === "hr") return "sneha";
  if (rnd === "screening" || rnd === "managerial") return "priya";
  const leads = DOMAINS[cfg.domain]?.leads || {};
  if (COMPANIES[cfg.company]?.startup && rnd !== "coding") return "arjun";
  if (leads[rnd]) return leads[rnd];
  if (rnd === "coding") return "venkatesh";
  return "rajesh";
}

export function catalog() {
  return {
    domains: DOMAINS, rounds: ROUNDS, levels: LEVELS, companies: COMPANIES, personas: PERSONAS,
    pressure: Object.fromEntries(Object.entries(PRESSURE).map(([k, v]) => [k, v.split(":")[0]])),
    company_sets: Object.fromEntries(Object.keys(DOMAINS).map((d) => [d, companiesFor(d)])),
  };
}
