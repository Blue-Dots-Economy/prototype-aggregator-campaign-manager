ALTER TABLE public.app_users DROP CONSTRAINT app_users_role_check;
ALTER TABLE public.app_users ADD CONSTRAINT app_users_role_check CHECK (role IN ('admin','jfc','jfc_readonly','hhh','samadhan','owner','coordinator','ecosystem','user','voicera'));
--> statement-breakpoint
UPDATE public.app_users SET role = 'hhh', updated_at = now() WHERE email = 'hhh@bluedots.com' AND role = 'jfc_readonly';
--> statement-breakpoint
UPDATE public.app_users SET role = 'samadhan', updated_at = now() WHERE email = 'samadhan@bluedots.com' AND role = 'jfc_readonly';