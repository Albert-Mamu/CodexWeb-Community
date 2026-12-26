import React from 'react'
import { Editor } from '@tinymce/tinymce-react'
import tinymce from 'tinymce'
import 'tinymce/icons/default'
import 'tinymce/themes/silver'
import 'tinymce/models/dom'
import 'tinymce/plugins/autolink'
import 'tinymce/plugins/code'
import 'tinymce/plugins/image'
import 'tinymce/plugins/link'
import 'tinymce/plugins/lists'
import 'tinymce/plugins/searchreplace'
import 'tinymce/plugins/table'
import 'tinymce/plugins/wordcount'
import 'tinymce/skins/ui/oxide/skin.min.css'
import uiContentCss from 'tinymce/skins/ui/oxide/content.min.css?url'
import defaultContentCss from 'tinymce/skins/content/default/content.min.css?url'
import { uploadMedia } from '../utils/cms'

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read the selected image.'))
    reader.readAsDataURL(file)
  })

const uploadEditorImage = async (blobInfo) => {
  const blob = blobInfo.blob()
  const dataUrl = await readFileAsDataUrl(blob)
  const result = await uploadMedia({
    fileName: blobInfo.filename(),
    mimeType: blob.type,
    dataUrl,
    altText: blobInfo.filename(),
  })
  return result.media.url
}

const ContentEditor = ({ value, onChange, editorRef }) => (
  <Editor
    tinymce={tinymce}
    value={value}
    onEditorChange={onChange}
    onInit={(_event, editor) => {
      editorRef.current = editor
    }}
    init={{
      license_key: 'gpl',
      height: 480,
      menubar: 'edit view insert format tools table',
      plugins: 'autolink code image link lists searchreplace table wordcount',
      toolbar:
        'undo redo | blocks | bold italic underline strikethrough | alignleft aligncenter alignright | bullist numlist | link image table | removeformat code',
      skin: false,
      content_css: [uiContentCss, defaultContentCss],
      images_upload_handler: uploadEditorImage,
      automatic_uploads: true,
      paste_data_images: false,
      branding: false,
      promotion: false,
      statusbar: true,
    }}
  />
)

export default ContentEditor
