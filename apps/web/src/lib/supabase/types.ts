
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "apps": {
                  Row: {
                    "createdAt": string,"data": Json | null,"docs": NonNullable<Json>,"id": string,"idea": NonNullable<Json>,"program": string | null,"readAt": string | null,"shareId": string | null,"state": NonNullable<Json>,"taskId": string | null,"title": string,"updatedAt": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"data"?: Json | null,"docs"?: NonNullable<Json>,"id"?: string,"idea": NonNullable<Json>,"program"?: string | null,"readAt"?: string | null,"shareId"?: string | null,"state"?: NonNullable<Json>,"taskId"?: string | null,"title": string,"updatedAt"?: string,"userId"?: string
                  }
                  Update: {
                    "createdAt"?: string,"data"?: Json | null,"docs"?: NonNullable<Json>,"id"?: string,"idea"?: NonNullable<Json>,"program"?: string | null,"readAt"?: string | null,"shareId"?: string | null,"state"?: NonNullable<Json>,"taskId"?: string | null,"title"?: string,"updatedAt"?: string,"userId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "apps_taskId_fkey"
      columns: ["taskId"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"extractions": {
                  Row: {
                    "createdAt": string,"found": NonNullable<Json>,"key": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"found": NonNullable<Json>,"key": string,"userId"?: string
                  }
                  Update: {
                    "createdAt"?: string,"found"?: NonNullable<Json>,"key"?: string,"userId"?: string
                  }
                  Relationships: [
                    
                  ]
                },"limits": {
                  Row: {
                    "kind": string,"perDay": number,"plan": string
                  }
                  ComputedFields: never
                  Insert: {
                    "kind": string,"perDay": number,"plan": string
                  }
                  Update: {
                    "kind"?: string,"perDay"?: number,"plan"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "about": string,"createdAt": string,"id": string,"plan": string
                  }
                  ComputedFields: never
                  Insert: {
                    "about"?: string,"createdAt"?: string,"id": string,"plan"?: string
                  }
                  Update: {
                    "about"?: string,"createdAt"?: string,"id"?: string,"plan"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tasks": {
                  Row: {
                    "createdAt": string,"id": string,"items": NonNullable<Json>,"pages": NonNullable<Json>,"title": string,"updatedAt": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"id"?: string,"items"?: NonNullable<Json>,"pages"?: NonNullable<Json>,"title": string,"updatedAt"?: string,"userId"?: string
                  }
                  Update: {
                    "createdAt"?: string,"id"?: string,"items"?: NonNullable<Json>,"pages"?: NonNullable<Json>,"title"?: string,"updatedAt"?: string,"userId"?: string
                  }
                  Relationships: [
                    
                  ]
                },"usage": {
                  Row: {
                    "createdAt": string,"id": number,"kind": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"id"?: never,"kind": string,"userId": string
                  }
                  Update: {
                    "createdAt"?: string,"id"?: never,"kind"?: string,"userId"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "quota":
{ Args: Record<PropertyKey, never>; Returns: {
              "kind": string,"limit": number,"used": number
            }[]
                           },
"shared_app":
{ Args: { "shareId": string }; Returns: {
              "data": Json,"idea": Json,"program": string,"readAt": string,"title": string
            }[]
                           },
"use_quota":
{ Args: { "kind": string }; Returns: number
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
