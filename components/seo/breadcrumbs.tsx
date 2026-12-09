import Link from "next/link";
import { Fragment } from "react";
import { JsonLd } from "@/components/seo/json-ld";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buildBreadcrumbJsonLd } from "@/lib/seo/structured-data";

export interface BreadcrumbEntry {
  name: string;
  path: string;
}

export function SeoBreadcrumbs({ items }: { items: BreadcrumbEntry[] }) {
  return (
    <>
      <JsonLd data={buildBreadcrumbJsonLd(items)} />
      <Breadcrumb className="mb-6">
        <BreadcrumbList>
          {items.map((item, idx) => {
            const isLast = idx === items.length - 1;
            return (
              <Fragment key={item.path}>
                <BreadcrumbItem>
                  {isLast ? (
                    <BreadcrumbPage>{item.name}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink render={<Link href={item.path} />}>{item.name}</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                {!isLast && <BreadcrumbSeparator />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
}
