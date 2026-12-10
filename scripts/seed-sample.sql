-- Sample rows for local screenshots only. Not real research output.
insert into developers (name, website, hq) values ('Emaar Properties','emaar.com','Dubai'),('Eagle Hills','eaglehills.com','Abu Dhabi'),('Acube Developments',null,'Dubai'),('Aldar Properties','aldar.com','Abu Dhabi'),('ROSHN','roshn.sa','Riyadh') on conflict do nothing;
insert into projects (dedupe_key,name,developer,developer_domain,city,country,region,project_type,announced_on,summary,source_url,source_title,recommended_brand,fit_reason,relevance,status) values
('s1','Sample Waterfront Towers','Sample Developer A','example.com','Dubai','UAE','Middle East','residential','2026-12-08','SAMPLE DATA: three residential towers on a waterfront plot, sales launch planned for Q1.','https://example.com/news/1','Sample press release','arqsix','Off-plan launch ahead, so renderings and a launch film are needed now.',9,'contacts_found'),
('s2','Sample Business District','Sample Developer B','example.org','Riyadh','Saudi Arabia','Middle East','mixed-use','2026-12-06','SAMPLE DATA: mixed-use office and retail district unveiled with a masterplan.','https://example.org/news/2','Sample news article','dotperspective','Masterplan just unveiled; an interactive sales tool fits the investor roadshow.',8,'new'),
('s3','Sample Hudson Lofts','Sample Developer C','example.net','New York','United States','United States','residential','2026-12-04','SAMPLE DATA: boutique condominium conversion in Manhattan.','https://example.net/news/3','Sample article','arqsix','Condo sales gallery opening next year.',6,'no_contacts');
insert into contacts (project_id,full_name,first_name,last_name,title,role,company,company_domain,linkedin_url,source_url,confidence,email,email_status,enrich_status)
select id,'Alex Sample','Alex','Sample','Director of Marketing','marketing','Sample Developer A','example.com','https://www.linkedin.com/in/example','https://example.com/team','high','alex@example.com','deliverable','found' from projects where dedupe_key='s1';
insert into contacts (project_id,full_name,first_name,last_name,title,role,company,company_domain,confidence,enrich_status)
select id,'Sam Example','Sam','Example','Head of Design','design','Sample Developer A','example.com','medium','enriching' from projects where dedupe_key='s1';
insert into drafts (contact_id,project_id,brand,subject,body,linkedin_note)
select c.id,c.project_id,'arqsix','Visuals for Sample Waterfront Towers','Congratulations on announcing Sample Waterfront Towers. A waterfront launch lives or dies on how buyers picture the view from their balcony before anything is built.

ARQSIX creates photorealistic exterior and interior renderings and short launch films for off-plan projects, so your sales team has finished-looking material from day one.

Would it help if I sent three examples from similar waterfront residential launches? Happy to keep it to a 15-minute call if easier.','Hi Alex, congratulations on the Sample Waterfront Towers launch. We create launch visuals for off-plan residential projects and would be glad to connect.'
from contacts c where c.full_name='Alex Sample';
insert into runs (kind,status,summary,finished_at) values
('discover','ok','SAMPLE: Found 3 projects, 3 new',now()),('contacts','ok','SAMPLE: Sample Waterfront Towers: 2 contacts',now()),('draft','ok','SAMPLE: 1 drafts written',now());
-- sample replies + mailbox snapshot (local screenshots only)
insert into replies (activity_id,channel,received_at,campaign_name,lead_email,lead_name,lead_company,from_email,mailbox,subject,body_html,forward_to,forward_status,forwarded_at)
values ('act_sample1','email',now()-interval '25 minutes','SAMPLE Dubai developers Q4','pat@example.com','Pat Example','Example Realty','pat@example.com','jozsef.merasz@arqsix-studio.com','Re: Visuals for your new tower','<p>Hi Jozsef,</p><p>Thanks for reaching out. Could you send a few samples of residential towers? We launch in February.</p><p>Best,<br>Pat</p>','jozsef.merasz@arqsix.com','sent',now()-interval '22 minutes'),
('act_sample2','linkedin',now()-interval '3 hours','SAMPLE US multifamily','kim@example.org','Kim Sample','Sample Homes',null,'remi.johnsen@dotperspective3d.com',null,'<p>Thanks for connecting! Happy to chat next week.</p>',null,'skipped',null);
update replies set forward_error='LinkedIn reply' where activity_id='act_sample2';
insert into mailbox_snapshots (taken_at, data) values (now()-interval '10 minutes', '[
{"id":"usm_1","email":"jozsef.merasz@arqsix.com","owner":"Jozsef","status":"CONNECTED","coldLimit":10,"warmupActive":true,"score":78,"campaigns":[],"incidents":[]},
{"id":"usm_2","email":"jozsef.merasz@arqsix-studio.com","owner":"Jozsef","status":"CONNECTED","coldLimit":30,"warmupActive":true,"score":86,"campaigns":[],"incidents":[]},
{"id":"usm_3","email":"joseph.m@arqsix3d.com","owner":"Jozsef","status":"CONNECTED","coldLimit":10,"warmupActive":true,"score":71,"campaigns":[],"incidents":[]},
{"id":"usm_4","email":"remi.johnsen@dotperspective-lab.com","owner":"Remi","status":"ERROR","coldLimit":30,"warmupActive":false,"score":64,"campaigns":[],"incidents":[{"type":"mailboxDisconnected","message":"SAMPLE: mailbox disconnected"}]}
]'::jsonb);
