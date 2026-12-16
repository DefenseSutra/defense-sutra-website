export const categories = [
  "All",
  "Indian Defence",
  "Missiles & Weapons",
  "DRDO & Research",
  "Aerospace & Aviation",
  "Military Technology",
  "International Defence",
  "Safety & Preparedness"
];

export const articles = [
  {
    slug: "understanding-indias-defence-ecosystem",
    title: "Understanding India's Defence Ecosystem",
    excerpt: "A beginner-friendly guide to the roles of the armed forces, the Ministry of Defence, DRDO and India's defence industry.",
    category: "Indian Defence",
    type: "Foundational explainer",
    readTime: "6 min read",
    featured: true,
    published: "16 December 2026",
    intro: "India's defence ecosystem is made up of institutions with different responsibilities. Understanding how they work together makes defence news easier to follow.",
    sections: [
      { heading: "The armed forces", paragraphs: ["The Indian Army, Indian Navy and Indian Air Force are the country's three military services. Each service has distinct operational responsibilities across land, maritime and air domains.", "Their work includes protecting national interests, maintaining readiness, supporting joint operations and responding to emergencies when directed by the government."] },
      { heading: "The Ministry of Defence", paragraphs: ["The Ministry of Defence provides the central policy and administrative framework for India's defence. It oversees important departments and organisations involved in defence policy, production, research and veterans' welfare."] },
      { heading: "Research, development and industry", paragraphs: ["The Defence Research and Development Organisation (DRDO) conducts research and develops technologies for defence applications. Public-sector companies and private industry also contribute to design, manufacturing, integration, maintenance and supply chains.", "A modern defence capability is rarely the work of one organisation. It depends on users, researchers, manufacturers, testing agencies and long-term support systems working together."] },
      { heading: "How to read defence announcements", paragraphs: ["When you see a defence announcement, identify what stage it describes: research, prototype development, testing, user evaluation, production, induction or operational deployment. These stages are not interchangeable.", "A prototype or successful test is an important milestone, but it does not automatically mean a system has entered service. Look for clear confirmation from the responsible organisation before drawing that conclusion."] }
    ],
    sources: [
      { label: "Ministry of Defence", url: "https://mod.gov.in/" },
      { label: "DRDO", url: "https://www.drdo.gov.in/" },
      { label: "Press Information Bureau", url: "https://pib.gov.in/" }
    ]
  },
  {
    slug: "radar-basics-how-radar-works",
    title: "Radar Basics: How Radar Systems Work",
    excerpt: "Learn the basic principles behind radio detection and ranging, from transmitted signals to target information.",
    category: "Military Technology",
    type: "Technology explainer",
    readTime: "5 min read",
    featured: false,
    published: "16 December 2026",
    intro: "Radar is a sensing technology used to detect objects and estimate information such as their range, direction and movement. It is used in defence, aviation, weather observation and maritime safety.",
    sections: [
      { heading: "What does radar mean?", paragraphs: ["Radar stands for Radio Detection and Ranging. A radar system transmits electromagnetic energy and analyses the signals that return after interacting with objects in the environment."] },
      { heading: "The basic operating principle", paragraphs: ["A radar transmitter sends out radio-frequency energy through an antenna. When some of that energy reflects from an object, the radar receiver detects the returning signal.", "By analysing the time taken for the signal to return, a radar can estimate range. The antenna direction and signal-processing methods help determine where the object is relative to the system."] },
      { heading: "What information can radar provide?", bullets: ["Range: an estimate of the distance to a detected object.", "Direction: the object's bearing or position relative to the radar.", "Radial velocity: movement towards or away from the radar, when the system supports Doppler measurement.", "Track: a sequence of detections that can help estimate an object's changing position."] },
      { heading: "Why radar matters in defence", paragraphs: ["Radar can support air surveillance, air defence, maritime awareness, weapon-system support and battlefield monitoring. Different radar designs are optimised for different tasks and operating environments.", "No radar is perfect. Performance can be affected by terrain, weather, clutter, interference, target characteristics and system design. A radar detection should be understood in the context of the complete sensor and command network."] }
    ],
    sources: [
      { label: "DRDO", url: "https://www.drdo.gov.in/" },
      { label: "Indian Space Research Organisation", url: "https://www.isro.gov.in/" }
    ]
  },
  {
    slug: "personal-emergency-preparedness-basics",
    title: "Personal Emergency Preparedness: A Practical Starting Point",
    excerpt: "Simple steps for preparing essential contacts, supplies and a family communication plan before an emergency.",
    category: "Safety & Preparedness",
    type: "Practical guide",
    readTime: "4 min read",
    featured: false,
    published: "16 December 2026",
    intro: "Preparedness starts with simple actions taken before an emergency. A small plan can help households communicate, access essential information and respond more calmly.",
    sections: [
      { heading: "Make a communication plan", bullets: ["Keep important phone numbers available offline as well as on your phone.", "Choose an out-of-area contact who can help family members share updates.", "Agree on a meeting point in case household members become separated.", "Know the local emergency numbers and official alert channels relevant to your area."] },
      { heading: "Prepare essential supplies", paragraphs: ["Keep drinking water, basic non-perishable food, a torch, spare batteries, a power bank, a first-aid kit and copies of essential documents in an accessible place.", "Review supplies periodically and replace expired items. Adapt the kit to local weather, terrain, household needs and the type of emergencies most relevant to your area."] },
      { heading: "Use reliable information", paragraphs: ["During an emergency, prioritise instructions from local authorities and recognised emergency-management agencies. Avoid forwarding unverified messages, rumours or old advisories.", "If an area is unsafe, follow official evacuation or shelter instructions rather than relying on social-media speculation."] },
      { heading: "Review the plan", paragraphs: ["Discuss the plan with everyone in the household, including children and older family members. Practise how to contact one another and where to meet. Update the plan when phone numbers, addresses or household circumstances change."] }
    ],
    sources: [
      { label: "National Disaster Management Authority", url: "https://ndma.gov.in/" },
      { label: "National Disaster Response Force", url: "https://ndrf.gov.in/" }
    ]
  }
];
