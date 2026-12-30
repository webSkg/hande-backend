import { prisma } from "@/lib/prisma";
import { areas, budgets } from "@/lib/about-schema";

const defaults = {
  heading: "Human dignity at the centre of every decision.",
  intro: "HEMT partners with communities to create practical and lasting access to education, health, and livelihood opportunities.",
  photo: "/baner.jpeg",
  photoDescription: "Children and HEMT volunteers gathered at a community event",
  story: "Community-led action guides HEMT from listening and planning through transparent delivery.",
  mission: "Our mission is to expand meaningful opportunity with dignity. Our vision is a future where every family can thrive.",
  objectives: "Practical support. Local leadership. Durable outcomes. HEMT maintains transparent planning, accountable reporting, and a clear focus on community priorities.",
  team: "Trustees, staff, volunteers, educators, health partners, and community representatives work together.",
  genZLabel: "Impact of Gen Z",
  genZHeading: "Young Minds, Bigger Change",
  genZLead: "Gen Z is not just the generation of tomorrow; they are the changemakers of today.",
  genZIntro: "At Health and Educational Management Trust, we believe that young minds have the power to transform society through compassion, innovation, leadership and action.",
  genZFocus: "Our young volunteers and professionals are working passionately towards creating a meaningful impact in the fields of:",
  genZAreas: [
    "Healthcare: Supporting underprivileged patients with medical assistance and healthcare awareness.",
    "Education: Promoting equal learning opportunities for children from disadvantaged communities.",
    "Food Distribution: Ensuring nutritious meals for people in need.",
    "Disaster Relief: Extending support to communities affected by natural disasters.",
    "Livelihood Development: Empowering individuals with skills and opportunities for a better future.",
    "Community Engagement: Inspiring young people to participate in social change.",
  ].join("\n"),
  genZAction: "We encourage Gen Z to move beyond social media awareness and become active contributors to real-world change.",
  genZVision: "Empowering young leaders to build a healthier, educated and more inclusive India.",
  genZBelief: "Young Generation. Stronger Communities. Sustainable Impact.",
  csrTitle: "Partner With Us. Create Lasting Impact.",
  csrIntro: "Join hands with us to create meaningful, measurable social impact through Corporate Social Responsibility initiatives.",
};
export function aboutFields(input:unknown) {
  const values = input && typeof input === "object" ? input as Record<string,unknown> : {};
  const copy = {...defaults};
  for (const key of Object.keys(copy) as Array<keyof typeof copy>) {
    const v = values[key];
    if (typeof v === "string" && v.trim() && v.length <= 2000) copy[key] = v.trim();
  }
  if (!/^\/(?:uploads\/)?[\w.-]+\.(?:png|jpe?g|webp)$/i.test(copy.photo) && !copy.photo.startsWith("https://res.cloudinary.com/")) copy.photo = defaults.photo;
  return copy;
}
export async function getAbout() {
  const saved = await prisma.siteSetting.findUnique({where:{key:"aboutShowcase"},select:{value:true}});
  return {...aboutFields(saved?.value),areas,budgets};
}
