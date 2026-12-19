import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";

const insights = defineCollection({
  loader: glob({ base: "./src/content/insights", pattern: "**/*.md" }),
  schema: z.object({
    title: z.string().min(1),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    excerpt: z.string().min(1),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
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
    coverAlt: z.string().optional(),
    intro: z.string().min(1),
    factChecked: z.boolean().default(false),
    sourcesVerified: z.boolean().default(false),
    rightsReviewed: z.boolean().default(false),
    safetyReviewed: z.boolean().default(false),
    editorApproved: z.boolean().default(false),
    editorialNote: z.string().optional(),
    sources: z.array(z.object({
      label: z.string(),
      url: z.string().url(),
    })).default([]),
  }),
});

export const collections = { insights };
