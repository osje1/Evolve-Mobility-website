CREATE TABLE "mailing_klanten" (
	"id" serial PRIMARY KEY NOT NULL,
	"dealer_id" integer NOT NULL,
	"merk_id" integer NOT NULL,
	"voornaam" text,
	"achternaam" text,
	"email" text NOT NULL,
	"email_hash" text NOT NULL,
	"kenteken" text NOT NULL,
	"lijst" text DEFAULT '' NOT NULL,
	"rdw_status" text,
	"rdw_merk" text,
	"rdw_model" text,
	"rdw_brandstof" text,
	"rdw_elektrisch" boolean,
	"rdw_datum_tenaamstelling" date,
	"rdw_opgehaald_op" timestamp with time zone,
	"volgende_stap" text,
	"volgende_verzending_op" timestamp with time zone,
	"laatste_stap" text,
	"laatste_verzending_op" timestamp with time zone,
	"gestopt_reden" text,
	"gestopt_op" timestamp with time zone,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mailing_klanten_stap_geldig" CHECK ("mailing_klanten"."volgende_stap" is null or "mailing_klanten"."volgende_stap" in ('uitnodiging', 'herinnering_1', 'herinnering_2')),
	CONSTRAINT "mailing_klanten_laatste_stap_geldig" CHECK ("mailing_klanten"."laatste_stap" is null or "mailing_klanten"."laatste_stap" in ('uitnodiging', 'herinnering_1', 'herinnering_2')),
	CONSTRAINT "mailing_klanten_reden_geldig" CHECK ("mailing_klanten"."gestopt_reden" is null or "mailing_klanten"."gestopt_reden" in ('handmatig', 'afgemeld', 'klacht', 'onbruikbaar'))
);
--> statement-breakpoint
CREATE TABLE "mailing_verzendingen" (
	"id" serial PRIMARY KEY NOT NULL,
	"klant_id" integer NOT NULL,
	"stap" text NOT NULL,
	"onderwerp" text NOT NULL,
	"tekst" text NOT NULL,
	"knoptekst" text NOT NULL,
	"link" text NOT NULL,
	"status" text NOT NULL,
	"fout" text,
	"resend_id" text,
	"omgeleid" boolean DEFAULT false NOT NULL,
	"gepland_voor" timestamp with time zone,
	"geclaimd_op" timestamp with time zone NOT NULL,
	"verzonden_op" timestamp with time zone,
	"dag" date NOT NULL,
	"email_hash" text NOT NULL,
	CONSTRAINT "mailing_verzendingen_status_geldig" CHECK ("mailing_verzendingen"."status" in ('bezig', 'verzonden', 'mislukt', 'onbekend')),
	CONSTRAINT "mailing_verzendingen_stap_geldig" CHECK ("mailing_verzendingen"."stap" in ('uitnodiging', 'herinnering_1', 'herinnering_2'))
);
--> statement-breakpoint
CREATE TABLE "mailing_instellingen" (
	"id" integer PRIMARY KEY NOT NULL,
	"gepauzeerd" boolean DEFAULT false NOT NULL,
	"herinnering_1_aan" boolean DEFAULT true NOT NULL,
	"herinnering_1_dagen" integer DEFAULT 7 NOT NULL,
	"herinnering_2_aan" boolean DEFAULT true NOT NULL,
	"herinnering_2_dagen" integer DEFAULT 14 NOT NULL,
	"verzendtijd" text DEFAULT '10:00' NOT NULL,
	"alleen_werkdagen" boolean DEFAULT true NOT NULL,
	"max_per_dag" integer DEFAULT 80 NOT NULL,
	"opruimen_maanden" integer DEFAULT 6 NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mailing_instellingen_een_rij" CHECK ("mailing_instellingen"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "mailing_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"merk_id" integer,
	"stap" text NOT NULL,
	"onderwerp" text NOT NULL,
	"tekst" text NOT NULL,
	"knoptekst" text NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mailing_templates_stap_geldig" CHECK ("mailing_templates"."stap" in ('uitnodiging', 'herinnering_1', 'herinnering_2'))
);
--> statement-breakpoint
CREATE TABLE "mailing_afmeldingen" (
	"email_hash" text PRIMARY KEY NOT NULL,
	"bron" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mailing_klanten" ADD CONSTRAINT "mailing_klanten_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailing_klanten" ADD CONSTRAINT "mailing_klanten_merk_id_merken_id_fk" FOREIGN KEY ("merk_id") REFERENCES "public"."merken"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailing_verzendingen" ADD CONSTRAINT "mailing_verzendingen_klant_id_mailing_klanten_id_fk" FOREIGN KEY ("klant_id") REFERENCES "public"."mailing_klanten"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailing_templates" ADD CONSTRAINT "mailing_templates_merk_id_merken_id_fk" FOREIGN KEY ("merk_id") REFERENCES "public"."merken"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mailing_klanten_dealer_kenteken_uniek" ON "mailing_klanten" USING btree ("dealer_id","kenteken");--> statement-breakpoint
CREATE INDEX "mailing_klanten_email_hash_idx" ON "mailing_klanten" USING btree ("email_hash");--> statement-breakpoint
CREATE INDEX "mailing_klanten_lijst_idx" ON "mailing_klanten" USING btree ("lijst");--> statement-breakpoint
CREATE INDEX "mailing_klanten_volgende_idx" ON "mailing_klanten" USING btree ("volgende_verzending_op") WHERE "mailing_klanten"."volgende_stap" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "mailing_verzendingen_klant_stap_uniek" ON "mailing_verzendingen" USING btree ("klant_id","stap") WHERE "mailing_verzendingen"."status" in ('bezig', 'verzonden', 'onbekend');--> statement-breakpoint
CREATE UNIQUE INDEX "mailing_verzendingen_adres_dag_uniek" ON "mailing_verzendingen" USING btree ("email_hash","dag") WHERE "mailing_verzendingen"."status" in ('bezig', 'verzonden', 'onbekend');--> statement-breakpoint
CREATE INDEX "mailing_verzendingen_klant_idx" ON "mailing_verzendingen" USING btree ("klant_id");--> statement-breakpoint
CREATE INDEX "mailing_verzendingen_dag_idx" ON "mailing_verzendingen" USING btree ("dag");--> statement-breakpoint
CREATE INDEX "mailing_verzendingen_resend_idx" ON "mailing_verzendingen" USING btree ("resend_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mailing_templates_merk_stap_uniek" ON "mailing_templates" USING btree (coalesce("merk_id", 0),"stap");