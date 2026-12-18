-- Fix attachments bucket MIME types and RLS policies for Teacher -> Student Assignment workflow
SET search_path = public, extensions;

-- 1. Ensure attachments bucket remains private and allows all supported assignment document/image MIME types
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'attachments',
  'attachments',
  false,
  20971520,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Replace storage_objects_select to allow students to read attachments belonging to their class assignments
DROP POLICY IF EXISTS storage_objects_select ON storage.objects;
CREATE POLICY storage_objects_select ON storage.objects FOR SELECT TO authenticated
  USING (
    (
      (bucket_id = 'attachments'::text)
      AND (
        ((storage.foldername(name))[1] = (auth.uid())::text)
        OR (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text]))
        OR (
          (public.safe_cast_uuid((storage.foldername(name))[1]) IS NOT NULL)
          AND public.is_parent_of(public.safe_cast_uuid((storage.foldername(name))[1]))
        )
        OR (
          (public.get_current_user_role() = ANY (ARRAY['teacher'::text, 'hod'::text]))
          AND (public.safe_cast_uuid((storage.foldername(name))[1]) IS NOT NULL)
          AND (
            EXISTS (
              SELECT 1
              FROM public.profiles p
              WHERE p.id = public.safe_cast_uuid((storage.foldername(objects.name))[1])
                AND p.role = 'student'::text
                AND p.status = 'active'::text
                AND public.is_teacher_assigned_to_class(auth.uid(), p.class_name)
            )
          )
        )
        OR (
          EXISTS (
            SELECT 1
            FROM public.assignments a
            JOIN public.profiles p ON p.id = auth.uid()
            WHERE (
              ('attachments/' || objects.name) = ANY (COALESCE(a.attachments, '{}'::text[]))
              OR objects.name = ANY (COALESCE(a.attachments, '{}'::text[]))
            )
              AND (
                p.class_name = ANY (a.classes)
                OR EXISTS (
                  SELECT 1 FROM public.students s
                  WHERE s.user_id = auth.uid()
                    AND s.class_name = ANY (a.classes)
                )
              )
          )
        )
      )
    )
    OR (
      (bucket_id = 'documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'hr_manager'::text, 'finance_manager'::text, 'accountant'::text, 'coe'::text, 'hod'::text, 'teacher'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
      )
    )
    OR (
      (bucket_id = 'student_documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'coe'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
        OR (
          (public.safe_cast_uuid((storage.foldername(name))[1]) IS NOT NULL)
          AND public.is_parent_of(public.safe_cast_uuid((storage.foldername(name))[1]))
        )
        OR (
          (public.get_current_user_role() = ANY (ARRAY['teacher'::text, 'hod'::text]))
          AND (public.safe_cast_uuid((storage.foldername(name))[1]) IS NOT NULL)
          AND (
            EXISTS (
              SELECT 1
              FROM public.profiles p
              WHERE p.id = public.safe_cast_uuid((storage.foldername(objects.name))[1])
                AND p.role = 'student'::text
                AND p.status = 'active'::text
                AND public.is_teacher_assigned_to_class(auth.uid(), p.class_name)
            )
          )
        )
      )
    )
    OR (
      (bucket_id = 'staff_documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'hr_manager'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
      )
    )
  );

-- 3. Replace storage_objects_insert to allow authenticated users in their own uid folder and teachers in assignments/
DROP POLICY IF EXISTS storage_objects_insert ON storage.objects;
CREATE POLICY storage_objects_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    (
      (bucket_id = 'attachments'::text)
      AND (
        ((storage.foldername(name))[1] = (auth.uid())::text)
        OR (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text]))
        OR (
          (public.get_current_user_role() = ANY (ARRAY['teacher'::text, 'hod'::text]))
          AND ((storage.foldername(name))[1] = 'assignments'::text)
        )
      )
    )
    OR (
      (bucket_id = 'documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'hr_manager'::text, 'finance_manager'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
      )
    )
    OR (
      (bucket_id = 'student_documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
      )
    )
    OR (
      (bucket_id = 'staff_documents'::text)
      AND (
        (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'hr_manager'::text]))
        OR ((storage.foldername(name))[1] = (auth.uid())::text)
      )
    )
  );
