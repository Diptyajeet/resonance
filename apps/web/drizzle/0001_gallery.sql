CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "collection" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"open" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collection_item" (
	"collection_id" text NOT NULL,
	"sculpture_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_item_collection_id_sculpture_id_pk" PRIMARY KEY("collection_id","sculpture_id")
);
--> statement-breakpoint
CREATE TABLE "comment" (
	"id" text PRIMARY KEY NOT NULL,
	"sculpture_id" text NOT NULL,
	"user_id" text NOT NULL,
	"moment" real NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "follow" (
	"user_id" text NOT NULL,
	"person_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_user_id_person_id_pk" PRIMARY KEY("user_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "like" (
	"user_id" text NOT NULL,
	"sculpture_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "like_user_id_sculpture_id_pk" PRIMARY KEY("user_id","sculpture_id")
);
--> statement-breakpoint
CREATE TABLE "look" (
	"sculpture_id" text PRIMARY KEY NOT NULL,
	"family" text NOT NULL,
	"form" "bytea" NOT NULL,
	"material" text,
	"still" "bytea"
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"kind" text NOT NULL,
	"sculpture_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "comment_id" text;--> statement-breakpoint
ALTER TABLE "sculpture" ADD COLUMN "fingerprint" vector(40);--> statement-breakpoint
ALTER TABLE "sculpture" ADD COLUMN "x" real;--> statement-breakpoint
ALTER TABLE "sculpture" ADD COLUMN "y" real;--> statement-breakpoint
ALTER TABLE "sculpture" ADD COLUMN "home_x" real;--> statement-breakpoint
ALTER TABLE "sculpture" ADD COLUMN "home_y" real;--> statement-breakpoint
ALTER TABLE "collection" ADD CONSTRAINT "collection_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_item" ADD CONSTRAINT "collection_item_collection_id_collection_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_item" ADD CONSTRAINT "collection_item_sculpture_id_sculpture_id_fk" FOREIGN KEY ("sculpture_id") REFERENCES "public"."sculpture"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_sculpture_id_sculpture_id_fk" FOREIGN KEY ("sculpture_id") REFERENCES "public"."sculpture"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow" ADD CONSTRAINT "follow_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow" ADD CONSTRAINT "follow_person_id_user_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "like" ADD CONSTRAINT "like_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "like" ADD CONSTRAINT "like_sculpture_id_sculpture_id_fk" FOREIGN KEY ("sculpture_id") REFERENCES "public"."sculpture"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "look" ADD CONSTRAINT "look_sculpture_id_sculpture_id_fk" FOREIGN KEY ("sculpture_id") REFERENCES "public"."sculpture"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_sculpture_id_sculpture_id_fk" FOREIGN KEY ("sculpture_id") REFERENCES "public"."sculpture"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_owner" ON "collection" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "comment_sculpture" ON "comment" USING btree ("sculpture_id","moment");--> statement-breakpoint
CREATE INDEX "follow_person" ON "follow" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "like_sculpture" ON "like" USING btree ("sculpture_id");--> statement-breakpoint
CREATE INDEX "notification_user" ON "notification" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_comment_id_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sculpture_place" ON "sculpture" USING btree ("x","y");--> statement-breakpoint
UPDATE "sculpture" SET "fingerprint" = ("analysis"."data"->>'fingerprint')::vector FROM "analysis" WHERE "analysis"."id" = "sculpture"."analysis_id";
