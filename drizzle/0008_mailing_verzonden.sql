-- Mailing: the Verzonden overview (every mail to a customer, kept one month), who stopped the invitations
-- of a customer, and indexes for a faster dashboard. Only additions: no existing column or row changes,
-- except that gestopt_door is filled in for customers that were already stopped.
CREATE TABLE "verzonden_mails" (
	"id" serial PRIMARY KEY NOT NULL,
	"soort" text NOT NULL,
	"status" text NOT NULL,
	"ontvanger_email" text NOT NULL,
	"ontvanger_naam" text,
	"afzender" text NOT NULL,
	"antwoord_naar" text,
	"onderwerp" text NOT NULL,
	"html" text NOT NULL,
	"tekst" text NOT NULL,
	"bijlagen" jsonb,
	"verstuurd_op" timestamp with time zone NOT NULL,
	"omgeleid" boolean DEFAULT false NOT NULL,
	"herbouwd" boolean DEFAULT false NOT NULL,
	"fout" text,
	"mailing_klant_id" integer,
	"boeking_id" integer,
	"mailing_verzending_id" integer,
	CONSTRAINT "verzonden_mails_status_geldig" CHECK ("verzonden_mails"."status" in ('verzonden', 'mislukt', 'onbekend')),
	CONSTRAINT "verzonden_mails_soort_geldig" CHECK ("verzonden_mails"."soort" in ('uitnodiging', 'herinnering_1', 'herinnering_2', 'bevestiging_klant', 'afwijzing', 'annulering'))
);
--> statement-breakpoint
ALTER TABLE "mailing_klanten" ADD COLUMN "gestopt_door" text;--> statement-breakpoint
UPDATE "mailing_klanten" SET "gestopt_door" = CASE "gestopt_reden" WHEN 'handmatig' THEN 'beheer' WHEN 'onbruikbaar' THEN 'systeem' ELSE 'klant' END WHERE "gestopt_reden" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "verzonden_mails" ADD CONSTRAINT "verzonden_mails_mailing_klant_id_mailing_klanten_id_fk" FOREIGN KEY ("mailing_klant_id") REFERENCES "public"."mailing_klanten"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verzonden_mails" ADD CONSTRAINT "verzonden_mails_boeking_id_boekingen_id_fk" FOREIGN KEY ("boeking_id") REFERENCES "public"."boekingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verzonden_mails" ADD CONSTRAINT "verzonden_mails_mailing_verzending_id_mailing_verzendingen_id_fk" FOREIGN KEY ("mailing_verzending_id") REFERENCES "public"."mailing_verzendingen"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verzonden_mails_verstuurd_idx" ON "verzonden_mails" USING btree ("verstuurd_op");--> statement-breakpoint
CREATE INDEX "verzonden_mails_klant_idx" ON "verzonden_mails" USING btree ("mailing_klant_id");--> statement-breakpoint
CREATE INDEX "verzonden_mails_boeking_idx" ON "verzonden_mails" USING btree ("boeking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "verzonden_mails_verzending_uniek" ON "verzonden_mails" USING btree ("mailing_verzending_id");--> statement-breakpoint
CREATE INDEX "boekingen_dealer_kenteken_idx" ON "boekingen" USING btree ("dealer_id","kenteken");--> statement-breakpoint
CREATE INDEX "boekingen_dealer_email_idx" ON "boekingen" USING btree ("dealer_id",lower("email"));--> statement-breakpoint
CREATE INDEX "boekingen_datum_vestiging_idx" ON "boekingen" USING btree ("datum","vestiging_id");--> statement-breakpoint
CREATE INDEX "mailing_klanten_verwijderd_idx" ON "mailing_klanten" USING btree ("verwijderd_op") WHERE "mailing_klanten"."verwijderd_op" is not null;--> statement-breakpoint
CREATE INDEX "mailing_klanten_dealer_email_idx" ON "mailing_klanten" USING btree ("dealer_id","email");--> statement-breakpoint
CREATE INDEX "mailing_verzendingen_geclaimd_idx" ON "mailing_verzendingen" USING btree ("geclaimd_op");--> statement-breakpoint
CREATE INDEX "presentie_dagen_afgerond_idx" ON "presentie_dagen" USING btree ("afgerond_op") WHERE "presentie_dagen"."afgerond_op" is not null;--> statement-breakpoint
ALTER TABLE "mailing_klanten" ADD CONSTRAINT "mailing_klanten_door_geldig" CHECK ("mailing_klanten"."gestopt_door" is null or "mailing_klanten"."gestopt_door" in ('beheer', 'klant', 'systeem'));