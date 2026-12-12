CREATE TYPE "assets"."catalog_entity" AS ENUM('SITE', 'ASSET_SITES');--> statement-breakpoint
CREATE TABLE "assets"."asset_sites" (
	"asset_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_sites_asset_id_site_id_pk" PRIMARY KEY("asset_id","site_id")
);
--> statement-breakpoint
CREATE TABLE "assets"."catalog_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity" "assets"."catalog_entity" NOT NULL,
	"entity_id" uuid NOT NULL,
	"operation" "assets"."history_operation" NOT NULL,
	"change_data" jsonb NOT NULL,
	"actor_id" varchar(100) NOT NULL,
	"request_id" varchar(100),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assets"."sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_code" varchar(30) NOT NULL,
	"name" varchar(120) NOT NULL,
	"address" varchar(200),
	"is_active" boolean DEFAULT true NOT NULL,
	"deactivation_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_site_code_unique" UNIQUE("site_code")
);
--> statement-breakpoint
ALTER TABLE "assets"."asset_sites" ADD CONSTRAINT "asset_sites_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "assets"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets"."asset_sites" ADD CONSTRAINT "asset_sites_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "assets"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_history_entity_idx" ON "assets"."catalog_history" USING btree ("entity","entity_id","occurred_at");