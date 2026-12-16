import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";

const insights = defineCollection({
  loader: glob({ base: "./src/content/insights", pattern: "**/*.md" }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    excerpt: z.string(),
    category: z.enum([
      "Indian Defence",
      "Missiles & Weapons",
      "DRDO & Research",
      "Aerospace & Aviation",
      "Military Technology",
      "International Defence",
      "Safety & Preparedness",
    ]),
    type: z.string().default("Explainer"),
    status: z.enum(["Draft", "Review", "Published"]).default("Draft"),
    published: z.coerce.date(),
    readTime: z.string().default("5 min read"),
    featured: z.boolean().default(false),
    cover: z.string().optional(),
    intro: z.string(),
    sources: z.array(z.object({
      label: z.string(),
      url: z.string().url(),
    })).default([]),
  }),
});

export const collections = { insights };
