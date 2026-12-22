"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";

export interface FaqAccordionItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

export function FaqAccordion({ items }: { items: FaqAccordionItem[] }) {
  return (
    <section aria-label="Frequently asked questions">
      <Accordion multiple className="divide-y rounded-lg border bg-card">
        {items.map((faq) => (
          <AccordionItem key={faq.id} value={faq.id} className="px-5">
            <AccordionTrigger className="items-center gap-4 py-4 hover:no-underline">
              <span className="flex-1 text-left font-medium text-foreground">{faq.question}</span>
              <Badge variant="secondary" className="shrink-0 font-normal">
                {faq.category}
              </Badge>
            </AccordionTrigger>
            <AccordionContent keepMounted className="pb-4 leading-relaxed text-muted-foreground">
              {faq.answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
