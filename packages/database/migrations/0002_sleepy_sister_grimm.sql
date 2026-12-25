CREATE TABLE "push_devices" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"auth" text NOT NULL,
	"p256dh" text NOT NULL,
	"demo" boolean NOT NULL,
	"practice" boolean NOT NULL,
	"batting" text NOT NULL,
	"silent" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_keys" (
	"id" integer PRIMARY KEY NOT NULL,
	"public_key" text NOT NULL,
	"private_key" text NOT NULL
);
