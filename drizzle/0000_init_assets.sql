CREATE SCHEMA "assets";
--> statement-breakpoint
CREATE TYPE "assets"."asset_status" AS ENUM('OPERATIONAL', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE');--> statement-breakpoint
CREATE TYPE "assets"."history_operation" AS ENUM('CREATE', 'UPDATE', 'DEACTIVATE');--> statement-breakpoint
CREATE TABLE "assets"."asset_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"operation" "assets"."history_operation" NOT NULL,
	"change_data" jsonb NOT NULL,
	"actor_id" varchar(100) NOT NULL,
	"request_id" varchar(100),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assets"."assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_code" varchar(30) NOT NULL,
	"name" varchar(120) NOT NULL,
	"model" varchar(120) NOT NULL,
	"status" "assets"."asset_status" DEFAULT 'OPERATIONAL' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"deactivation_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_asset_code_unique" UNIQUE("asset_code")
);
--> statement-breakpoint
ALTER TABLE "assets"."asset_history" ADD CONSTRAINT "asset_history_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "assets"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_history_asset_occurred_idx" ON "assets"."asset_history" USING btree ("asset_id","occurred_at");