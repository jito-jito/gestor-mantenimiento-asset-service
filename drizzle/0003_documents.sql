ALTER TYPE "assets"."catalog_entity" ADD VALUE 'DOCUMENT';--> statement-breakpoint
CREATE TABLE "assets"."asset_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"title" varchar(150) NOT NULL,
	"file_name" varchar(200) NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"storage_key" varchar(300) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"deactivation_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"uploaded_by" varchar(100) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assets"."asset_documents" ADD CONSTRAINT "asset_documents_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "assets"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_documents_asset_idx" ON "assets"."asset_documents" USING btree ("asset_id");