export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      app_users: {
        Row: {
          active: boolean
          created_at: string
          district: string | null
          email: string
          id: string
          name: string | null
          node_name: string | null
          node_type: string | null
          password_hash: string | null
          program: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          district?: string | null
          email: string
          id?: string
          name?: string | null
          node_name?: string | null
          node_type?: string | null
          password_hash?: string | null
          program?: string | null
          role: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          district?: string | null
          email?: string
          id?: string
          name?: string | null
          node_name?: string | null
          node_type?: string | null
          password_hash?: string | null
          program?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      atlas_cohort_members: {
        Row: {
          category: string | null
          cohort_id: string | null
          confidence: number | null
          district: string | null
          id: string
          intent: number | null
          is_exploration: boolean | null
          is_urgent: boolean | null
          last_call_date: string | null
          match: number | null
          match_reason: string | null
          match_score: number | null
          matched_job_id: string | null
          phone_masked: string | null
          priority_score: number | null
          reason: string | null
          region: string | null
          segment: string | null
          total_campaigns: number | null
          urgency: number | null
          urgency_reason: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          cohort_id?: string | null
          confidence?: number | null
          district?: string | null
          id?: string
          intent?: number | null
          is_exploration?: boolean | null
          is_urgent?: boolean | null
          last_call_date?: string | null
          match?: number | null
          match_reason?: string | null
          match_score?: number | null
          matched_job_id?: string | null
          phone_masked?: string | null
          priority_score?: number | null
          reason?: string | null
          region?: string | null
          segment?: string | null
          total_campaigns?: number | null
          urgency?: number | null
          urgency_reason?: string | null
        }
        Update: {
          category?: string | null
          cohort_id?: string | null
          confidence?: number | null
          district?: string | null
          id?: string
          intent?: number | null
          is_exploration?: boolean | null
          is_urgent?: boolean | null
          last_call_date?: string | null
          match?: number | null
          match_reason?: string | null
          match_score?: number | null
          matched_job_id?: string | null
          phone_masked?: string | null
          priority_score?: number | null
          reason?: string | null
          region?: string | null
          segment?: string | null
          total_campaigns?: number | null
          urgency?: number | null
          urgency_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atlas_cohort_members_cohort_id_fkey"
            columns: ["cohort_id"]
            isOneToOne: false
            referencedRelation: "atlas_cohorts"
            referencedColumns: ["id"]
          },
        ]
      }
      atlas_cohorts: {
        Row: {
          budget: number | null
          confidence_min: number | null
          cooldown_days: number | null
          created_at: string | null
          created_by: string | null
          explore_pct: number | null
          fairness: Json | null
          id: string
          max_campaigns: number | null
          model_mark: string | null
          narration: string | null
          params: Json | null
          program: string | null
          region: string | null
          run_date: string | null
          status: string
          total_count: number | null
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          confidence_min?: number | null
          cooldown_days?: number | null
          created_at?: string | null
          created_by?: string | null
          explore_pct?: number | null
          fairness?: Json | null
          id?: string
          max_campaigns?: number | null
          model_mark?: string | null
          narration?: string | null
          params?: Json | null
          program?: string | null
          region?: string | null
          run_date?: string | null
          status?: string
          total_count?: number | null
        }
        Update: {
          budget?: number | null
          confidence_min?: number | null
          cooldown_days?: number | null
          created_at?: string | null
          created_by?: string | null
          explore_pct?: number | null
          fairness?: Json | null
          id?: string
          max_campaigns?: number | null
          model_mark?: string | null
          narration?: string | null
          params?: Json | null
          program?: string | null
          region?: string | null
          run_date?: string | null
          status?: string
          total_count?: number | null
        }
        Relationships: []
      }
      atlas_control: {
        Row: {
          dispatch_enabled: boolean
          id: boolean
          killed: boolean
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          dispatch_enabled?: boolean
          id?: boolean
          killed?: boolean
          updated_at?: string | null
        }
        Update: {
          dispatch_enabled?: boolean
          id?: boolean
          killed?: boolean
          updated_at?: string | null
        }
        Relationships: []
      }
      autopilot_audit: {
        Row: {
          action: string
          actor: string
          created_at: string
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Relationships: []
      }
      autopilot_contact_status: {
        Row: {
          answered_evenings: number | null
          evenings: number | null
          last_day: string | null
          next_due: string | null
          phone_key: string
          program: string | null
          reason: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answered_evenings?: number | null
          evenings?: number | null
          last_day?: string | null
          next_due?: string | null
          phone_key: string
          program?: string | null
          reason: string
          status: string
          updated_at?: string
        }
        Update: {
          answered_evenings?: number | null
          evenings?: number | null
          last_day?: string | null
          next_due?: string | null
          phone_key?: string
          program?: string | null
          reason?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      autopilot_do_not_call: {
        Row: {
          added_at: string
          added_by: string | null
          phone_key: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          phone_key: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          phone_key?: string
        }
        Relationships: []
      }
      autopilot_holdout: {
        Row: {
          cycle_start: string
          phone_key: string
          plan_id: number | null
        }
        ComputedFields: never
        Insert: {
          cycle_start: string
          phone_key: string
          plan_id?: number | null
        }
        Update: {
          cycle_start?: string
          phone_key?: string
          plan_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "autopilot_holdout_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "autopilot_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      autopilot_plan_items: {
        Row: {
          agent_id: string
          audience: string
          batch_id: string | null
          concurrency: number
          contacts: NonNullable<Json>
          id: number
          left_out: NonNullable<Json>
          people: number
          plan_id: number
          position: number
          why: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          audience: string
          batch_id?: string | null
          concurrency: number
          contacts: NonNullable<Json>
          id?: number
          left_out: NonNullable<Json>
          people: number
          plan_id: number
          position: number
          why: NonNullable<Json>
        }
        Update: {
          agent_id?: string
          audience?: string
          batch_id?: string | null
          concurrency?: number
          contacts?: NonNullable<Json>
          id?: number
          left_out?: NonNullable<Json>
          people?: number
          plan_id?: number
          position?: number
          why?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "autopilot_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "autopilot_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      autopilot_plans: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          building_since: string | null
          built_at: string | null
          city: string
          completed_at: string | null
          day: string
          id: number
          lines: number
          removed_on_approve: number | null
          status: string
          warnings: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          building_since?: string | null
          built_at?: string | null
          city: string
          completed_at?: string | null
          day: string
          id?: number
          lines?: number
          removed_on_approve?: number | null
          status?: string
          warnings?: NonNullable<Json>
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          building_since?: string | null
          built_at?: string | null
          city?: string
          completed_at?: string | null
          day?: string
          id?: number
          lines?: number
          removed_on_approve?: number | null
          status?: string
          warnings?: NonNullable<Json>
        }
        Relationships: []
      }
      autopilot_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      bd_aggregators: {
        Row: {
          coordinator_org_id: string
          coordinator_org_name: string | null
          coordinator_type: string | null
          instance: string
          loaded_at: string
          org_id: string | null
          org_name: string | null
          test_flag: boolean | null
        }
        ComputedFields: never
        Insert: {
          coordinator_org_id: string
          coordinator_org_name?: string | null
          coordinator_type?: string | null
          instance: string
          loaded_at: string
          org_id?: string | null
          org_name?: string | null
          test_flag?: boolean | null
        }
        Update: {
          coordinator_org_id?: string
          coordinator_org_name?: string | null
          coordinator_type?: string | null
          instance?: string
          loaded_at?: string
          org_id?: string | null
          org_name?: string | null
          test_flag?: boolean | null
        }
        Relationships: []
      }
      bd_item_actions: {
        Row: {
          action_id: string
          created_at: string | null
          instance: string
          loaded_at: string
          source_item_owner: string | null
        }
        ComputedFields: never
        Insert: {
          action_id: string
          created_at?: string | null
          instance: string
          loaded_at: string
          source_item_owner?: string | null
        }
        Update: {
          action_id?: string
          created_at?: string | null
          instance?: string
          loaded_at?: string
          source_item_owner?: string | null
        }
        Relationships: []
      }
      bd_items: {
        Row: {
          created_by: string | null
          instance: string
          item_id: string
          loaded_at: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          instance: string
          item_id: string
          loaded_at: string
        }
        Update: {
          created_by?: string | null
          instance?: string
          item_id?: string
          loaded_at?: string
        }
        Relationships: []
      }
      bd_sync_stage: {
        Row: {
          payload: NonNullable<Json>
          row_key: string
          run_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          payload: NonNullable<Json>
          row_key: string
          run_id: string
          table_name: string
        }
        Update: {
          payload?: NonNullable<Json>
          row_key?: string
          run_id?: string
          table_name?: string
        }
        Relationships: []
      }
      bd_sync_state: {
        Row: {
          id: boolean
          last_error: string | null
          run_id: string | null
          started_at: string | null
          sync_token: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          last_error?: string | null
          run_id?: string | null
          started_at?: string | null
          sync_token?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: boolean
          last_error?: string | null
          run_id?: string | null
          started_at?: string | null
          sync_token?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      bd_users: {
        Row: {
          created_at: string | null
          domains: string[] | null
          id: string
          instance: string
          loaded_at: string
          onboarded_by_org_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          domains?: string[] | null
          id: string
          instance: string
          loaded_at: string
          onboarded_by_org_id?: string | null
        }
        Update: {
          created_at?: string | null
          domains?: string[] | null
          id?: string
          instance?: string
          loaded_at?: string
          onboarded_by_org_id?: string | null
        }
        Relationships: []
      }
      bot_call_findings: {
        Row: {
          agent: string
          batch_id: string | null
          call_id: string
          day: string | null
          detector: string
          signature: string
          snippet: string | null
          turn: number
          turns: number
        }
        ComputedFields: never
        Insert: {
          agent: string
          batch_id?: string | null
          call_id: string
          day?: string | null
          detector: string
          signature: string
          snippet?: string | null
          turn: number
          turns: number
        }
        Update: {
          agent?: string
          batch_id?: string | null
          call_id?: string
          day?: string | null
          detector?: string
          signature?: string
          snippet?: string | null
          turn?: number
          turns?: number
        }
        Relationships: []
      }
      bot_call_scans: {
        Row: {
          call_id: string
          detector_version: number
          scanned_at: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          detector_version: number
          scanned_at?: string
        }
        Update: {
          call_id?: string
          detector_version?: number
          scanned_at?: string
        }
        Relationships: []
      }
      bot_call_steps: {
        Row: {
          agent: string
          batch_id: string | null
          bot_lines: number
          call_id: string
          day: string | null
          last_bot_hash: string | null
          last_bot_line: string | null
          last_turn: number
          line_hashes: string | null
          max_bot_run: number
          max_tool_repeat: number
          tool_count: number
          tool_seq: string | null
          turns: number
        }
        ComputedFields: never
        Insert: {
          agent: string
          batch_id?: string | null
          bot_lines?: number
          call_id: string
          day?: string | null
          last_bot_hash?: string | null
          last_bot_line?: string | null
          last_turn?: number
          line_hashes?: string | null
          max_bot_run?: number
          max_tool_repeat?: number
          tool_count?: number
          tool_seq?: string | null
          turns?: number
        }
        Update: {
          agent?: string
          batch_id?: string | null
          bot_lines?: number
          call_id?: string
          day?: string | null
          last_bot_hash?: string | null
          last_bot_line?: string | null
          last_turn?: number
          line_hashes?: string | null
          max_bot_run?: number
          max_tool_repeat?: number
          tool_count?: number
          tool_seq?: string | null
          turns?: number
        }
        Relationships: []
      }
      bot_doctor_cache: {
        Row: {
          computed_at: string
          key: string
          value: NonNullable<Json>
          version: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          key: string
          value: NonNullable<Json>
          version: string
        }
        Update: {
          computed_at?: string
          key?: string
          value?: NonNullable<Json>
          version?: string
        }
        Relationships: []
      }
      bot_doctor_state: {
        Row: {
          key: string
          updated_at: string
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: []
      }
      bot_issue_status: {
        Row: {
          agent: string
          fixed_on: string | null
          note: string | null
          ref: string | null
          signature: string
          status: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          agent: string
          fixed_on?: string | null
          note?: string | null
          ref?: string | null
          signature: string
          status: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          agent?: string
          fixed_on?: string | null
          note?: string | null
          ref?: string | null
          signature?: string
          status?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      call_rows: {
        Row: {
          applications_count: number | null
          applied_to_job: boolean | null
          call_answered: boolean | null
          call_duration_seconds: number | null
          call_engaged: boolean | null
          call_id: string
          call_outcome: string | null
          call_status: string | null
          campaign_date: string | null
          campaign_day: string
          campaign_type: string | null
          channel: string
          city_campaign: string | null
          connection_id: string | null
          data: NonNullable<Json>
          drop_reason: string | null
          id: string
          intent_score: number | null
          job_status: string | null
          language: string | null
          new_job_posted: string | null
          phases_reached: string | null
          phone: string | null
          program: string
          row_hash: string | null
          synced_at: string
          talent_insights_shown: string | null
          tried_to_apply: boolean | null
        }
        ComputedFields: never
        Insert: {
          applications_count?: number | null
          applied_to_job?: boolean | null
          call_answered?: boolean | null
          call_duration_seconds?: number | null
          call_engaged?: boolean | null
          call_id?: string
          call_outcome?: string | null
          call_status?: string | null
          campaign_date?: string | null
          campaign_day?: string
          campaign_type?: string | null
          channel?: string
          city_campaign?: string | null
          connection_id?: string | null
          data: NonNullable<Json>
          drop_reason?: string | null
          id?: string
          intent_score?: number | null
          job_status?: string | null
          language?: string | null
          new_job_posted?: string | null
          phases_reached?: string | null
          phone?: string | null
          program: string
          row_hash?: string | null
          synced_at?: string
          talent_insights_shown?: string | null
          tried_to_apply?: boolean | null
        }
        Update: {
          applications_count?: number | null
          applied_to_job?: boolean | null
          call_answered?: boolean | null
          call_duration_seconds?: number | null
          call_engaged?: boolean | null
          call_id?: string
          call_outcome?: string | null
          call_status?: string | null
          campaign_date?: string | null
          campaign_day?: string
          campaign_type?: string | null
          channel?: string
          city_campaign?: string | null
          connection_id?: string | null
          data?: NonNullable<Json>
          drop_reason?: string | null
          id?: string
          intent_score?: number | null
          job_status?: string | null
          language?: string | null
          new_job_posted?: string | null
          phases_reached?: string | null
          phone?: string | null
          program?: string
          row_hash?: string | null
          synced_at?: string
          talent_insights_shown?: string | null
          tried_to_apply?: boolean | null
        }
        Relationships: []
      }
      call_rows_np: {
        Row: {
          applications_count: number | null
          applied_to_job: boolean | null
          call_answered: boolean | null
          call_duration_seconds: number | null
          call_engaged: boolean | null
          call_id: string
          call_outcome: string | null
          call_status: string | null
          campaign_date: string | null
          campaign_day: string
          campaign_type: string | null
          channel: string
          city_campaign: string | null
          connection_id: string | null
          data: NonNullable<Json>
          drop_reason: string | null
          id: string
          intent_score: number | null
          job_status: string | null
          language: string | null
          new_job_posted: string | null
          phases_reached: string | null
          phone: string | null
          program: string
          row_hash: string | null
          synced_at: string
          talent_insights_shown: string | null
          tried_to_apply: boolean | null
        }
        ComputedFields: never
        Insert: {
          applications_count?: number | null
          applied_to_job?: boolean | null
          call_answered?: boolean | null
          call_duration_seconds?: number | null
          call_engaged?: boolean | null
          call_id?: string
          call_outcome?: string | null
          call_status?: string | null
          campaign_date?: string | null
          campaign_day?: string
          campaign_type?: string | null
          channel?: string
          city_campaign?: string | null
          connection_id?: string | null
          data: NonNullable<Json>
          drop_reason?: string | null
          id?: string
          intent_score?: number | null
          job_status?: string | null
          language?: string | null
          new_job_posted?: string | null
          phases_reached?: string | null
          phone?: string | null
          program: string
          row_hash?: string | null
          synced_at?: string
          talent_insights_shown?: string | null
          tried_to_apply?: boolean | null
        }
        Update: {
          applications_count?: number | null
          applied_to_job?: boolean | null
          call_answered?: boolean | null
          call_duration_seconds?: number | null
          call_engaged?: boolean | null
          call_id?: string
          call_outcome?: string | null
          call_status?: string | null
          campaign_date?: string | null
          campaign_day?: string
          campaign_type?: string | null
          channel?: string
          city_campaign?: string | null
          connection_id?: string | null
          data?: NonNullable<Json>
          drop_reason?: string | null
          id?: string
          intent_score?: number | null
          job_status?: string | null
          language?: string | null
          new_job_posted?: string | null
          phases_reached?: string | null
          phone?: string | null
          program?: string
          row_hash?: string | null
          synced_at?: string
          talent_insights_shown?: string | null
          tried_to_apply?: boolean | null
        }
        Relationships: []
      }
      campaign_requests: {
        Row: {
          agent_id: string
          agent_name: string | null
          batch_id: string | null
          batch_name: string
          campaign_date: string | null
          campaign_day: string | null
          campaign_type: string | null
          channel: string | null
          city_campaign: string | null
          cohort_filters: Json | null
          cohort_intent: string | null
          concurrency: number | null
          contact_count: number
          contacts: NonNullable<Json>
          created_at: string
          decline_reason: string | null
          id: string
          language: string | null
          max_retries: number | null
          note: string | null
          program: string
          region: string | null
          requested_by: string | null
          retry_after_hrs: number | null
          reviewer_email: string | null
          schedule: Json | null
          selected_statuses: Json | null
          source: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_name?: string | null
          batch_id?: string | null
          batch_name: string
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          channel?: string | null
          city_campaign?: string | null
          cohort_filters?: Json | null
          cohort_intent?: string | null
          concurrency?: number | null
          contact_count?: number
          contacts?: NonNullable<Json>
          created_at?: string
          decline_reason?: string | null
          id?: string
          language?: string | null
          max_retries?: number | null
          note?: string | null
          program: string
          region?: string | null
          requested_by?: string | null
          retry_after_hrs?: number | null
          reviewer_email?: string | null
          schedule?: Json | null
          selected_statuses?: Json | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          agent_name?: string | null
          batch_id?: string | null
          batch_name?: string
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          channel?: string | null
          city_campaign?: string | null
          cohort_filters?: Json | null
          cohort_intent?: string | null
          concurrency?: number | null
          contact_count?: number
          contacts?: NonNullable<Json>
          created_at?: string
          decline_reason?: string | null
          id?: string
          language?: string | null
          max_retries?: number | null
          note?: string | null
          program?: string
          region?: string | null
          requested_by?: string | null
          retry_after_hrs?: number | null
          reviewer_email?: string | null
          schedule?: Json | null
          selected_statuses?: Json | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      cron_hook_keys: {
        Row: {
          created_at: string
          job: string
          key_value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job: string
          key_value: string
        }
        Update: {
          created_at?: string
          job?: string
          key_value?: string
        }
        Relationships: []
      }
      donation_events: {
        Row: {
          created_at: string
          detail: Json | null
          id: string
          submission_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: Json | null
          id?: string
          submission_id?: string | null
          type: string
        }
        Update: {
          created_at?: string
          detail?: Json | null
          id?: string
          submission_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "donation_events_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "donation_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      donation_submissions: {
        Row: {
          amount_sek: number | null
          city: string | null
          comment: string | null
          country: string | null
          created_at: string
          csv_content: string | null
          email: string
          email_status: string | null
          error: string | null
          first_name: string
          id: string
          last_name: string
          payment_method: string | null
          pays_towards: string | null
          phone: string | null
          plan: string
          postal: string | null
          session_token: string | null
          status: string
          street: string | null
          zeffy_contact_id: string | null
          zeffy_payment_id: string | null
          zeffy_tags: Json | null
        }
        ComputedFields: never
        Insert: {
          amount_sek?: number | null
          city?: string | null
          comment?: string | null
          country?: string | null
          created_at?: string
          csv_content?: string | null
          email: string
          email_status?: string | null
          error?: string | null
          first_name: string
          id?: string
          last_name: string
          payment_method?: string | null
          pays_towards?: string | null
          phone?: string | null
          plan: string
          postal?: string | null
          session_token?: string | null
          status?: string
          street?: string | null
          zeffy_contact_id?: string | null
          zeffy_payment_id?: string | null
          zeffy_tags?: Json | null
        }
        Update: {
          amount_sek?: number | null
          city?: string | null
          comment?: string | null
          country?: string | null
          created_at?: string
          csv_content?: string | null
          email?: string
          email_status?: string | null
          error?: string | null
          first_name?: string
          id?: string
          last_name?: string
          payment_method?: string | null
          pays_towards?: string | null
          phone?: string | null
          plan?: string
          postal?: string | null
          session_token?: string | null
          status?: string
          street?: string | null
          zeffy_contact_id?: string | null
          zeffy_payment_id?: string | null
          zeffy_tags?: Json | null
        }
        Relationships: []
      }
      kkb_sync_cursor: {
        Row: {
          done: boolean
          last_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          done?: boolean
          last_id?: string
          source: string
          updated_at?: string
        }
        Update: {
          done?: boolean
          last_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      launched_batch_inputs: {
        Row: {
          batch_id: string
          contact_name: string | null
          created_at: string
          id: string
          normalized_phone: string
          program: string
          raw: NonNullable<Json>
          recommendations: string | null
          updated_at: string
          user_intent: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          contact_name?: string | null
          created_at?: string
          id?: string
          normalized_phone: string
          program: string
          raw?: NonNullable<Json>
          recommendations?: string | null
          updated_at?: string
          user_intent?: string | null
        }
        Update: {
          batch_id?: string
          contact_name?: string | null
          created_at?: string
          id?: string
          normalized_phone?: string
          program?: string
          raw?: NonNullable<Json>
          recommendations?: string | null
          updated_at?: string
          user_intent?: string | null
        }
        Relationships: []
      }
      launched_batches: {
        Row: {
          agent_id: string | null
          agent_name: string | null
          batch_id: string
          batch_name: string | null
          campaign_date: string | null
          campaign_day: string | null
          campaign_type: string | null
          city_campaign: string | null
          created_at: string
          language: string | null
          program: string
          region: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_name?: string | null
          batch_id: string
          batch_name?: string | null
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          created_at?: string
          language?: string | null
          program: string
          region?: string | null
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          agent_name?: string | null
          batch_id?: string
          batch_name?: string | null
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          created_at?: string
          language?: string | null
          program?: string
          region?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      north_star_config: {
        Row: {
          enabled: boolean
          key: string
          program: string
          sort: number
          threshold: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          key: string
          program: string
          sort?: number
          threshold?: number | null
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          key?: string
          program?: string
          sort?: number
          threshold?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      program_agents: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          last_error: string | null
          name: string
          program: string
          status: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          last_error?: string | null
          name?: string
          program: string
          status?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          last_error?: string | null
          name?: string
          program?: string
          status?: string
        }
        Relationships: []
      }
      program_export_targets: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          label: string | null
          last_error: string | null
          last_exported_at: string | null
          program: string
          sheet_id: string
          tab_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string | null
          last_error?: string | null
          last_exported_at?: string | null
          program: string
          sheet_id?: string
          tab_name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string | null
          last_error?: string | null
          last_exported_at?: string | null
          program?: string
          sheet_id?: string
          tab_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      program_sync_state: {
        Row: {
          last_error: string | null
          last_synced_at: string | null
          program: string
          row_count: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_error?: string | null
          last_synced_at?: string | null
          program: string
          row_count?: number
          status?: string
          updated_at?: string
        }
        Update: {
          last_error?: string | null
          last_synced_at?: string | null
          program?: string
          row_count?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      raya_agents: {
        Row: {
          active: boolean
          agent_id: string
          last_call_at: string | null
          name: string
          program: string
          raya_total: number | null
          resume_offset: number
          synced_at: string | null
          total_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          agent_id: string
          last_call_at?: string | null
          name?: string
          program: string
          raya_total?: number | null
          resume_offset?: number
          synced_at?: string | null
          total_at?: string | null
        }
        Update: {
          active?: boolean
          agent_id?: string
          last_call_at?: string | null
          name?: string
          program?: string
          raya_total?: number | null
          resume_offset?: number
          synced_at?: string | null
          total_at?: string | null
        }
        Relationships: []
      }
      raya_batches: {
        Row: {
          agent_id: string
          agent_name: string
          batch_id: string
          created_at: string | null
          name: string | null
          raw: NonNullable<Json>
          status: string | null
          synced_at: string
          total_contacts: number | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_name?: string
          batch_id: string
          created_at?: string | null
          name?: string | null
          raw?: NonNullable<Json>
          status?: string | null
          synced_at?: string
          total_contacts?: number | null
        }
        Update: {
          agent_id?: string
          agent_name?: string
          batch_id?: string
          created_at?: string | null
          name?: string | null
          raw?: NonNullable<Json>
          status?: string | null
          synced_at?: string
          total_contacts?: number | null
        }
        Relationships: []
      }
      raya_call_details: {
        Row: {
          call_id: string
          outputs: NonNullable<Json>
          transcript: Json | null
        }
        ComputedFields: never
        Insert: {
          call_id: string
          outputs?: NonNullable<Json>
          transcript?: Json | null
        }
        Update: {
          call_id?: string
          outputs?: NonNullable<Json>
          transcript?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "raya_call_details_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: true
            referencedRelation: "raya_calls"
            referencedColumns: ["call_id"]
          },
        ]
      }
      raya_calls: {
        Row: {
          agent_id: string
          agent_name: string
          applications: number
          applied: boolean | null
          batch_id: string | null
          call_id: string
          call_uuid: string | null
          callback_asked: boolean | null
          callback_at: string | null
          connected: boolean
          contact_id: string | null
          day: string | null
          detail_attempted_at: string | null
          detail_attempts: number
          detail_error: string | null
          direction: string | null
          drop_reason: string | null
          duration_s: number | null
          end_stage: string | null
          engaged: boolean | null
          fields: NonNullable<Json>
          hour: number | null
          is_test: boolean
          phone: string | null
          phone_key: string | null
          program: string
          recording_url: string | null
          started_at: string | null
          status: string | null
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_name?: string
          applications?: number
          applied?: boolean | null
          batch_id?: string | null
          call_id: string
          call_uuid?: string | null
          callback_asked?: boolean | null
          callback_at?: string | null
          connected?: boolean
          contact_id?: string | null
          day?: string | null
          detail_attempted_at?: string | null
          detail_attempts?: number
          detail_error?: string | null
          direction?: string | null
          drop_reason?: string | null
          duration_s?: number | null
          end_stage?: string | null
          engaged?: boolean | null
          fields?: NonNullable<Json>
          hour?: number | null
          is_test?: boolean
          phone?: string | null
          phone_key?: string | null
          program: string
          recording_url?: string | null
          started_at?: string | null
          status?: string | null
          synced_at?: string
        }
        Update: {
          agent_id?: string
          agent_name?: string
          applications?: number
          applied?: boolean | null
          batch_id?: string | null
          call_id?: string
          call_uuid?: string | null
          callback_asked?: boolean | null
          callback_at?: string | null
          connected?: boolean
          contact_id?: string | null
          day?: string | null
          detail_attempted_at?: string | null
          detail_attempts?: number
          detail_error?: string | null
          direction?: string | null
          drop_reason?: string | null
          duration_s?: number | null
          end_stage?: string | null
          engaged?: boolean | null
          fields?: NonNullable<Json>
          hour?: number | null
          is_test?: boolean
          phone?: string | null
          phone_key?: string | null
          program?: string
          recording_url?: string | null
          started_at?: string | null
          status?: string | null
          synced_at?: string
        }
        Relationships: []
      }
      raya_sync_runs: {
        Row: {
          batches: number
          calls: number
          error: string | null
          finished_at: string | null
          id: number
          started_at: string
          status: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          batches?: number
          calls?: number
          error?: string | null
          finished_at?: string | null
          id?: number
          started_at?: string
          status: string
          trigger: string
        }
        Update: {
          batches?: number
          calls?: number
          error?: string | null
          finished_at?: string | null
          id?: number
          started_at?: string
          status?: string
          trigger?: string
        }
        Relationships: []
      }
      reviewers: {
        Row: {
          added_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          email: string
        }
        Update: {
          added_at?: string
          email?: string
        }
        Relationships: []
      }
      sheet_connections: {
        Row: {
          channel: string
          created_at: string
          enabled: boolean
          id: string
          last_error: string | null
          last_synced_at: string | null
          name: string
          program: string
          row_count: number | null
          sheet_id: string
          status: string
          tab_name: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          name: string
          program: string
          row_count?: number | null
          sheet_id: string
          status?: string
          tab_name?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          name?: string
          program?: string
          row_count?: number | null
          sheet_id?: string
          status?: string
          tab_name?: string | null
        }
        Relationships: []
      }
      transcript_reviews: {
        Row: {
          call_id: string | null
          call_outcome: string | null
          campaign_day: string | null
          campaign_type: string | null
          city_campaign: string | null
          company_name: string | null
          contact_phone: string | null
          created_at: string
          dataset: string | null
          id: string
          job_id: string | null
          job_status_correct: string | null
          job_status_in_master: string | null
          language: string | null
          output_fields_accurate: string | null
          overall_rating: number | null
          quantitative_issues: string | null
          review_type: string | null
          reviewer_email: string | null
          reviewer_name: string | null
          reviewer_notes: string | null
          summary_match: string | null
          turn_flags: string | null
        }
        ComputedFields: never
        Insert: {
          call_id?: string | null
          call_outcome?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          company_name?: string | null
          contact_phone?: string | null
          created_at?: string
          dataset?: string | null
          id?: string
          job_id?: string | null
          job_status_correct?: string | null
          job_status_in_master?: string | null
          language?: string | null
          output_fields_accurate?: string | null
          overall_rating?: number | null
          quantitative_issues?: string | null
          review_type?: string | null
          reviewer_email?: string | null
          reviewer_name?: string | null
          reviewer_notes?: string | null
          summary_match?: string | null
          turn_flags?: string | null
        }
        Update: {
          call_id?: string | null
          call_outcome?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          company_name?: string | null
          contact_phone?: string | null
          created_at?: string
          dataset?: string | null
          id?: string
          job_id?: string | null
          job_status_correct?: string | null
          job_status_in_master?: string | null
          language?: string | null
          output_fields_accurate?: string | null
          overall_rating?: number | null
          quantitative_issues?: string | null
          review_type?: string | null
          reviewer_email?: string | null
          reviewer_name?: string | null
          reviewer_notes?: string | null
          summary_match?: string | null
          turn_flags?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      kkb_grid: {
        Row: {
          applications_count: number | null
          applied_to_job: string | null
          call_answered: string | null
          call_datetime_ist: string | null
          call_duration_seconds: number | null
          call_engaged: string | null
          call_id: string | null
          call_language: string | null
          call_outcome: string | null
          call_recording_url: string | null
          call_transcript: string | null
          campaign_date: string | null
          campaign_day: string | null
          campaign_type: string | null
          city_campaign: string | null
          drop_reason: string | null
          final_summary: string | null
          intent_score: number | null
          intent_score_reasoning: string | null
          jobs_applied: string | null
          jobs_failed_to_apply: string | null
          jobs_recommended: string | null
          jobs_shown: string | null
          language: string | null
          phone: string | null
          primary_topic: string | null
          seeker_name: string | null
          tried_to_apply: string | null
          user_intent: string | null
        }
        ComputedFields: never
        Insert: {
          applications_count?: number | null
          applied_to_job?: never
          call_answered?: never
          call_datetime_ist?: never
          call_duration_seconds?: number | null
          call_engaged?: never
          call_id?: string | null
          call_language?: never
          call_outcome?: string | null
          call_recording_url?: never
          call_transcript?: never
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          drop_reason?: string | null
          final_summary?: never
          intent_score?: number | null
          intent_score_reasoning?: never
          jobs_applied?: never
          jobs_failed_to_apply?: never
          jobs_recommended?: never
          jobs_shown?: never
          language?: string | null
          phone?: string | null
          primary_topic?: never
          seeker_name?: never
          tried_to_apply?: never
          user_intent?: never
        }
        Update: {
          applications_count?: number | null
          applied_to_job?: never
          call_answered?: never
          call_datetime_ist?: never
          call_duration_seconds?: number | null
          call_engaged?: never
          call_id?: string | null
          call_language?: never
          call_outcome?: string | null
          call_recording_url?: never
          call_transcript?: never
          campaign_date?: string | null
          campaign_day?: string | null
          campaign_type?: string | null
          city_campaign?: string | null
          drop_reason?: string | null
          final_summary?: never
          intent_score?: number | null
          intent_score_reasoning?: never
          jobs_applied?: never
          jobs_failed_to_apply?: never
          jobs_recommended?: never
          jobs_shown?: never
          language?: string | null
          phone?: string | null
          primary_topic?: never
          seeker_name?: never
          tried_to_apply?: never
          user_intent?: never
        }
        Relationships: []
      }
    }
    Functions: {
      app_user_login: {
        Args: { _email: string; _password?: string }
        Returns: {
          district: string
          email: string
          name: string
          node_name: string
          node_type: string
          program: string
          role: string
        }[]
      }
      autopilot_claim_plan: {
        Args: { p_city: string; p_day: string }
        Returns: {
          building_since: string
          id: number
        }[]
      }
      autopilot_edit_item: {
        Args: { p_actor: string; p_change: Json; p_item: number }
        Returns: number
      }
      autopilot_expire: { Args: Record<PropertyKey, never>; Returns: number }
      autopilot_finish_plan: {
        Args: {
          p_claim: string
          p_id: number
          p_lines: number
          p_warnings: Json
        }
        Returns: boolean
      }
      autopilot_reject_plan: {
        Args: { p_actor: string; p_plan: number }
        Returns: boolean
      }
      autopilot_release_plan: {
        Args: { p_claim: string; p_id: number }
        Returns: undefined
      }
      autopilot_replace_items: {
        Args: { p_holdout: Json; p_items: Json; p_plan: number }
        Returns: undefined
      }
      autopilot_tonight: { Args: { p_day: string }; Returns: Json }
      bd_arm_catalog: {
        Args: { p_instance: string }
        Returns: {
          coordinator_org_id: string
          coordinator_org_name: string
          coordinator_type: string
          org_id: string
          org_name: string
        }[]
      }
      bd_begin_sync: { Args: { p_run: string }; Returns: boolean }
      bd_finish_sync: {
        Args: { p_error?: string; p_run: string }
        Returns: string
      }
      bd_participant_facts: {
        Args: { p_ids?: string[]; p_instance: string }
        Returns: {
          applications: number
          coordinator_org_id: string
          id: string
          joined: string
          kind: string
          lifecycle: string
          live_postings: number
        }[]
      }
      bot_doctor_arg_values: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          first_day: string
          last_day: string
          n: number
          signature: string
          value: string
        }[]
      }
      bot_doctor_batch_info: {
        Args: { p_ids: string[] }
        Returns: {
          batch_id: string
          name: string
          of: number
        }[]
      }
      bot_doctor_bots: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent: string
        }[]
      }
      bot_doctor_campaign_summary: { Args: { p_batch: string }; Returns: Json }
      bot_doctor_campaigns: {
        Args: { p_limit: number }
        Returns: {
          agent: string
          batch_id: string
          day: string
          finished: boolean
          name: string
        }[]
      }
      bot_doctor_campaigns_in_scope: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          batch_id: string
          day: string
          name: string
          of: number
        }[]
      }
      bot_doctor_claim_alerts: {
        Args: { p_day: string; p_expected: Json; p_keys: string[] }
        Returns: boolean
      }
      bot_doctor_daily_series: {
        Args: { p_from: string; p_to: string }
        Returns: {
          agent: string
          answered: number
          app: number
          app_of: number
          calls: number
          day: string
          eng: number
          eng_of: number
          findings: Json
          out_of: number
          outcomes: Json
          scans: number
        }[]
      }
      bot_doctor_first_batch_after_fix: {
        Args: { p_agent: string; p_fixed_on: string; p_signature: string }
        Returns: {
          batch_id: string
          calls: number
          of: number
        }[]
      }
      bot_doctor_first_seen: {
        Args: { p_sigs: string[] }
        Returns: {
          agent: string
          first_day: string
          signature: string
        }[]
      }
      bot_doctor_goals: { Args: { p_today: string }; Returns: Json }
      bot_doctor_morning: { Args: { p_day: string }; Returns: Json }
      bot_doctor_outcomes: {
        Args: { p_from: string; p_to: string }
        Returns: {
          agent: string
          answered: number
          engaged_n: number
          engaged_of: number
          examples: string[]
          known: number
          n: number
          outcome: string
          result_n: number
          result_of: number
          share: number
        }[]
      }
      bot_doctor_previous_batch: { Args: { p_batch: string }; Returns: string }
      bot_doctor_prune: { Args: { p_since: string }; Returns: undefined }
      bot_doctor_rule_groups: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          examples: string[]
          first_day: string
          last_day: string
          n: number
          signature: string
          snippet: string
        }[]
      }
      bot_doctor_rule_per_batch: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          batch_id: string
          n: number
          signature: string
        }[]
      }
      bot_doctor_save_scan: {
        Args: {
          p_findings: Json
          p_ids: string[]
          p_steps: Json
          p_version: number
        }
        Returns: undefined
      }
      bot_doctor_scan_queue: {
        Args: {
          p_agents: string[]
          p_limit: number
          p_since: string
          p_version: number
        }
        Returns: {
          agent: string
          batch_id: string
          call_id: string
          day: string
        }[]
      }
      bot_doctor_scanned: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          n: number
        }[]
      }
      bot_doctor_step_rows: {
        Args: { p_batch: string; p_from: string; p_to: string }
        Returns: {
          agent: string
          applied: boolean
          bot_lines: number
          call_id: string
          duration_s: number
          end_stage: string
          engaged: boolean
          last_bot_hash: string
          last_bot_line: string
          last_turn: number
          line_hashes: string
          max_bot_run: number
          max_tool_repeat: number
          started_at: string
          tool_count: number
          tool_seq: string
          turns: number
        }[]
      }
      bot_doctor_version: { Args: Record<PropertyKey, never>; Returns: string }
      calls_overview: {
        Args: {
          p_agent_ids?: string[]
          p_direction?: string
          p_from: string
          p_program?: string
          p_to: string
        }
        Returns: Json
      }
      campaign_batch_deep: {
        Args: { p_batch_ids: string[]; p_from?: string; p_program?: string }
        Returns: Json
      }
      campaign_batch_peers: {
        Args: { p_batch_id: string; p_from?: string; p_program?: string }
        Returns: {
          answered: number
          batch_id: string
          first_day: string
          name: string
          no_words: number
          opening: number
          people: number
          reached: number
          staged: number
          talk: number
          voicemail: number
        }[]
      }
      campaign_batch_stats: {
        Args: { p_batch_ids: string[]; p_from?: string; p_program?: string }
        Returns: {
          batch_id: string
          calls: number
          connected: number
          first_day: string
          last_call: string
          last_day: string
          out_calls: number
          out_connected: number
          people: number
          reached: number
        }[]
      }
      dispatch_autopilot_hook: { Args: { p_job: string }; Returns: number }
      dispatch_bot_doctor_hook: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dispatch_raya_sync_hook: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dispatch_sync_snapshots_hook: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_bluedot_members: {
        Args: {
          p_coordinator_id?: string
          p_instance: string
          p_kind?: string
          p_org_id?: string
        }
        Returns: {
          applications: number
          id: string
          joined: string
          kind: string
          lifecycle: string
          live_postings: number
        }[]
      }
      get_bluedot_rollup: {
        Args: { p_instance: string }
        Returns: {
          coordinator_org_id: string
          coordinator_org_name: string
          coordinator_type: string
          org_id: string
          org_name: string
          p_active: number
          p_applied: number
          p_inactive: number
          p_live_postings: number
          p_new: number
          p_total: number
          s_active: number
          s_applied: number
          s_at_risk: number
          s_inactive: number
          s_new: number
          s_total: number
          updated_at: string
        }[]
      }
      get_campaign_drop_causes: {
        Args: {
          _campaign: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_campaign_drop_causes_np: {
        Args: {
          _campaign: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_campaign_list: {
        Args: {
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_campaign_list_np: {
        Args: {
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_cron_secret: { Args: { p_job: string }; Returns: string }
      get_dkb_campaign_causes: {
        Args: {
          _campaign: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_dkb_campaign_causes_np: {
        Args: {
          _campaign: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_dkb_drop_analysis: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_dkb_drop_analysis_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_funnel_call_ids: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _stage?: string
          _state?: string
        }
        Returns: Json
      }
      get_funnel_call_ids_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _stage?: string
          _state?: string
        }
        Returns: Json
      }
      get_funnel_durations: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_funnel_durations_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_kkb_call_outcomes: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_kkb_call_outcomes_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_kkb_drop_analysis: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_kkb_drop_analysis_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _state?: string
        }
        Returns: Json
      }
      get_program_aggregate_payload: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_aggregate_payload_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_aggregates: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_aggregates_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_metric_groups: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_metric_groups_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_metrics_raw: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_program_metrics_raw_np: {
        Args: {
          _campaign?: string
          _campaign_type?: string
          _channel?: string
          _date_from?: string
          _date_to?: string
          _program: string
          _state?: string
        }
        Returns: Json
      }
      get_raya_call_detail_retries: {
        Args: { _limit?: number; _older_than: string }
        Returns: {
          agent_id: string
          agent_name: string
          applications: number
          applied: boolean | null
          batch_id: string | null
          call_id: string
          call_uuid: string | null
          callback_asked: boolean | null
          callback_at: string | null
          connected: boolean
          contact_id: string | null
          day: string | null
          detail_attempted_at: string | null
          detail_attempts: number
          detail_error: string | null
          direction: string | null
          drop_reason: string | null
          duration_s: number | null
          end_stage: string | null
          engaged: boolean | null
          fields: NonNullable<Json>
          hour: number | null
          is_test: boolean
          phone: string | null
          phone_key: string | null
          program: string
          recording_url: string | null
          started_at: string | null
          status: string | null
          synced_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "raya_calls"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_raya_sync_dashboard: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mark_raya_unknown_end_stages: {
        Args: { _limit?: number; _started_before: string }
        Returns: number
      }
      raya_callback_asked: { Args: { p_value: Json }; Returns: boolean }
      raya_callback_at: { Args: { p_value: Json }; Returns: string }
      raya_desired_end_stage: {
        Args: {
          p_connected: boolean
          p_current: string
          p_duration_s: number
          p_now: string
          p_started_at: string
          p_transcript: Json
        }
        Returns: string
      }
      raya_end_stage: {
        Args: { p_duration_s: number; p_transcript: Json }
        Returns: string
      }
      raya_fields_of: { Args: { p_out: Json }; Returns: Json }
      raya_location_flags: { Args: { p_out: Json }; Returns: Json }
      record_raya_call_detail_failure: {
        Args: { _attempted_at: string; _call_id: string; _error: string }
        Returns: undefined
      }
      results_filter_options: {
        Args: {
          p_agent_ids?: string[]
          p_direction?: string
          p_from?: string
          p_program?: string
          p_to?: string
        }
        Returns: Json
      }
      results_flag: { Args: { value: string }; Returns: boolean }
      results_overview: {
        Args: {
          p_agent_ids?: string[]
          p_direction?: string
          p_from: string
          p_program?: string
          p_to: string
        }
        Returns: Json
      }
      results_recent_campaigns: {
        Args: {
          p_agent_ids?: string[]
          p_direction?: string
          p_from: string
          p_program?: string
          p_to: string
        }
        Returns: Json
      }
      results_scope: {
        Args: {
          p_agent_ids: string[]
          p_direction: string
          p_from: string
          p_program: string
          p_to: string
        }
        Returns: {
          agent_id: string
          agent_name: string
          applications: number
          applied: boolean | null
          batch_id: string | null
          call_id: string
          call_uuid: string | null
          callback_asked: boolean | null
          callback_at: string | null
          connected: boolean
          contact_id: string | null
          day: string | null
          detail_attempted_at: string | null
          detail_attempts: number
          detail_error: string | null
          direction: string | null
          drop_reason: string | null
          duration_s: number | null
          end_stage: string | null
          engaged: boolean | null
          fields: NonNullable<Json>
          hour: number | null
          is_test: boolean
          phone: string | null
          phone_key: string | null
          program: string
          recording_url: string | null
          started_at: string | null
          status: string | null
          synced_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "raya_calls"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      upsert_app_user: {
        Args: {
          _active?: boolean
          _district: string
          _email: string
          _name: string
          _node_name: string
          _node_type: string
          _password?: string
          _program: string
          _role: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
