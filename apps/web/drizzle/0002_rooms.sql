CREATE TABLE "room" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "room_piece" (
	"room_id" text NOT NULL,
	"sculpture_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_piece_room_id_sculpture_id_pk" PRIMARY KEY("room_id","sculpture_id")
);
--> statement-breakpoint
ALTER TABLE "room" ADD CONSTRAINT "room_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_piece" ADD CONSTRAINT "room_piece_room_id_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."room"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "room_owner" ON "room" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "room_piece_sculpture" ON "room_piece" USING btree ("sculpture_id");