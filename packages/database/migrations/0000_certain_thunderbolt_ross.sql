CREATE TYPE "public"."user_role" AS ENUM('fan', 'admin');--> statement-breakpoint
CREATE TABLE "audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "balls" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" integer NOT NULL,
	"over_no" integer NOT NULL,
	"seq" integer NOT NULL,
	"ball_in_over" integer NOT NULL,
	"legal" boolean NOT NULL,
	"batter" uuid NOT NULL,
	"bowler" uuid NOT NULL,
	"bat_runs" integer DEFAULT 0 NOT NULL,
	"extras" integer DEFAULT 0 NOT NULL,
	"extra_type" text,
	"wicket" jsonb,
	"score_after" jsonb NOT NULL,
	"commentary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balls_match_id_seq_pk" PRIMARY KEY("match_id","seq"),
	CONSTRAINT "ball_bounds" CHECK ("balls"."seq">0 and "balls"."ball_in_over" between 1 and 6 and "balls"."bat_runs">=0 and "balls"."extras">=0)
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_length" CHECK (length("chat_messages"."text") between 1 and 280)
);
--> statement-breakpoint
CREATE TABLE "cycles" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cycles_match_id_cycle_pk" PRIMARY KEY("match_id","cycle"),
	CONSTRAINT "positive_cycle" CHECK ("cycles"."cycle">0)
);
--> statement-breakpoint
CREATE TABLE "innings" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" integer NOT NULL,
	"team" text NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"wickets" integer DEFAULT 0 NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"target" integer,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "innings_match_id_cycle_innings_pk" PRIMARY KEY("match_id","cycle","innings"),
	CONSTRAINT "innings_bounds" CHECK ("innings"."innings" in (1,2) and "innings"."runs">=0 and "innings"."wickets" between 0 and 10 and "innings"."legal_balls">=0)
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"team_a" text NOT NULL,
	"team_b" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"current_cycle" integer DEFAULT 1 NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"simulation" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" text NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "overs" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" integer NOT NULL,
	"over_no" integer NOT NULL,
	"first_seq" integer,
	"closing_seq" integer,
	"runs" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	CONSTRAINT "overs_match_id_cycle_innings_over_no_pk" PRIMARY KEY("match_id","cycle","innings","over_no"),
	CONSTRAINT "over_number" CHECK ("overs"."over_no">0)
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" integer NOT NULL,
	"over_no" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"bucket" text NOT NULL,
	"points" integer,
	"scored_at" timestamp with time zone,
	"void" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_pick" UNIQUE("match_id","cycle","innings","over_no","user_id"),
	CONSTRAINT "pick_range" CHECK ("predictions"."bucket" in ('0-5','6-10','11+') and "predictions"."points" in (0,3,10))
);
--> statement-breakpoint
CREATE TABLE "roster" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"player" uuid NOT NULL,
	"team" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "roster_match_id_cycle_player_pk" PRIMARY KEY("match_id","cycle","player"),
	CONSTRAINT "roster_match_id_cycle_team_position_unique" UNIQUE("match_id","cycle","team","position")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "summaries" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" integer NOT NULL,
	"highlights" jsonb NOT NULL,
	CONSTRAINT "summaries_match_id_cycle_innings_pk" PRIMARY KEY("match_id","cycle","innings")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'fan' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "normalized_email" CHECK ("users"."email"=lower(trim("users"."email")))
);
--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_batter_players_id_fk" FOREIGN KEY ("batter") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_players_id_fk" FOREIGN KEY ("bowler") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_cycle_innings_over_no_overs_match_id_cycle_innings_over_no_fk" FOREIGN KEY ("match_id","cycle","innings","over_no") REFERENCES "public"."overs"("match_id","cycle","innings","over_no") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_cycle_cycles_match_id_cycle_fk" FOREIGN KEY ("match_id","cycle") REFERENCES "public"."cycles"("match_id","cycle") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overs" ADD CONSTRAINT "overs_match_id_cycle_innings_innings_match_id_cycle_innings_fk" FOREIGN KEY ("match_id","cycle","innings") REFERENCES "public"."innings"("match_id","cycle","innings") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_cycle_innings_over_no_overs_match_id_cycle_innings_over_no_fk" FOREIGN KEY ("match_id","cycle","innings","over_no") REFERENCES "public"."overs"("match_id","cycle","innings","over_no") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster" ADD CONSTRAINT "roster_player_players_id_fk" FOREIGN KEY ("player") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster" ADD CONSTRAINT "roster_match_id_cycle_cycles_match_id_cycle_fk" FOREIGN KEY ("match_id","cycle") REFERENCES "public"."cycles"("match_id","cycle") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_match_id_cycle_innings_innings_match_id_cycle_innings_fk" FOREIGN KEY ("match_id","cycle","innings") REFERENCES "public"."innings"("match_id","cycle","innings") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_match" ON "audit" USING btree ("match_id","created_at");--> statement-breakpoint
CREATE INDEX "delivery_history" ON "balls" USING btree ("match_id","cycle","innings","over_no","seq");--> statement-breakpoint
CREATE INDEX "chat_recent" ON "chat_messages" USING btree ("match_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "pending_events" ON "outbox" USING btree ("created_at") WHERE "outbox"."sent_at" IS NULL;--> statement-breakpoint
CREATE INDEX "picks_cycle_user" ON "predictions" USING btree ("match_id","cycle","user_id");--> statement-breakpoint
CREATE INDEX "sessions_user" ON "sessions" USING btree ("user_id");