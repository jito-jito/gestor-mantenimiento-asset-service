ALTER TYPE "assets"."catalog_entity" ADD VALUE 'SPARE_PART';--> statement-breakpoint
CREATE TABLE "assets"."spare_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"part_code" varchar(30) NOT NULL,
	"name" varchar(120) NOT NULL,
	"unit" varchar(20) DEFAULT 'unidad' NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"min_stock" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"deactivation_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spare_parts_part_code_unique" UNIQUE("part_code")
);
