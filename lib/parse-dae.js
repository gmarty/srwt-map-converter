import assert from 'node:assert'
import pkg from '../package.json' with { type: 'json' }
import { Xml } from './xml.js'
import {
  defaultParser,
  UINT8,
  UINT16,
  UINT32,
  FLOAT,
  END,
} from './utils/helper.js'

export default async (file, colladaVersion = '1.4.1') => {
  const xml = new Xml().openNode('COLLADA')

  if (colladaVersion === '1.4.1') {
    xml
      .setAttribute('xmlns', 'http://www.collada.org/2005/11/COLLADASchema')
      .setAttribute('version', '1.4.1')
  } else {
    xml
      .setAttribute('xmlns', 'http://www.collada.org/2008/03/COLLADASchema')
      .setAttribute('version', '1.5.0')
  }

  await parseAsset(file, xml)
  await parseAnimations(file, xml)
  await parseControllers(file, xml)
  await parseImages(file, xml, colladaVersion)
  await parseMaterials(file, xml)
  await parseEffects(file, xml, colladaVersion)
  await parseGeometries(file, xml)
  await parseVisualScenes(file, xml)
  await parseScene(file, xml)

  xml.closeNode() // COLLADA

  return xml.getString()
}

const parseAsset = async (file, xml) => {
  const assetFile = `${file}.dae.asset`
  const parser = await defaultParser(assetFile)
  const { name, version } = pkg
  const date = new Date().toISOString()
  const upAxis = parser.next()

  xml
    .openNode('asset')
    .openNode('contributor')

    .openNode('author')
    .setContent(`${name} contributors`)
    .closeNode()

    .openNode('authoring_tool')
    .setContent(`${name} (version ${version})`)
    .closeNode()

    .closeNode()

    .openNode('created')
    .setContent(date)
    .closeNode()

    .openNode('modified')
    .setContent(date)
    .closeNode()

    .openNode('up_axis')
    .setContent(upAxis.value)
    .closeNode()

    .closeNode()
}

const parseAnimations = async (file, xml) => {
  const animationsFile = `${file}.dae.animations`
  const parser = await defaultParser(animationsFile, UINT16)
  const { value: animationsCount } = parser.next()

  if (animationsCount === 0) {
    return
  }

  const SEMANTICS = {
    4: 'INPUT',
    6: 'INTERPOLATION',
    12: 'OUTPUT',
  }

  const parseSource = () => {
    const { value: sourceId } = parser.next()
    console.log('sourceId', sourceId)

    const { value: sourceName } = parser.next()
    console.log('sourceName', sourceName)
    // The name is optional in Collada and always omitted in this dataset.
    assert.equal(sourceName, '')

    // 1 for float_array and 2 for Name_array.
    const { value: arrayType } = parser.next(UINT16)
    console.log('arrayType', arrayType)
    assert(arrayType === 1 || arrayType === 2)
    const isNameArray = arrayType === 2

    const { value: accessorRecordMarker } = parser.next(UINT16)
    console.log('accessorRecordMarker', accessorRecordMarker)
    assert.equal(accessorRecordMarker, 257)

    const { value: paramsCount } = parser.next(UINT16)
    console.log('paramsCount', paramsCount)

    const { value: accessorSource } = parser.next()
    console.log('accessorSource', accessorSource)

    const { value: accessorCount } = parser.next(UINT32)
    console.log('count', accessorCount)

    const { value: accessorStride } = parser.next(UINT32)
    console.log('stride', accessorStride)

    const params = []
    for (let i = 0; i < paramsCount; i++) {
      const { value: paramName } = parser.next()
      const { value: paramSid } = parser.next()
      const { value: paramType } = parser.next()
      const { value: paramSemantic } = parser.next()
      const { value: paramValue } = parser.next()
      console.log('param', paramName, paramType)
      // These are optional and always omitted in this dataset.
      assert.equal(paramSid, '')
      assert.equal(paramSemantic, '')
      assert.equal(paramValue, '')

      params.push({
        name: paramName,
        type: paramType,
      })
    }

    const { value: arrayRecordMarker } = parser.next(UINT16)
    console.log('arrayRecordMarker', arrayRecordMarker)
    assert.equal(arrayRecordMarker, isNameArray ? 257 : 256)

    const { value: arrayCount } = parser.next(UINT32)
    console.log('arrayCount', arrayCount)
    assert.equal(arrayCount, accessorCount * accessorStride)

    const { value: arrayId } = parser.next()
    console.log('arrayId', arrayId)

    const values = []
    if (isNameArray) {
      const { value: magic } = parser.next(UINT16)
      console.log('magic', magic)
      assert.equal(magic, 1)

      for (let i = 0; i < arrayCount; i++) {
        const { value: name } = parser.next()
        values.push(name)
      }
    } else {
      // The matrices are already row-major here, unlike in the visual scenes.
      for (let i = 0; i < arrayCount; i++) {
        const { value: float } = parser.next(FLOAT)
        values.push(float)
      }
    }

    xml
      .openNode('source')
      .setAttribute('id', sourceId)

      .openNode(isNameArray ? 'Name_array' : 'float_array')
      .setAttribute('id', arrayId)
      .setAttribute('count', arrayCount)
      .setContent(values.join(' '))
      .closeNode()

      .openNode('technique_common')
      .openNode('accessor')
      .setAttribute('source', accessorSource)
      .setAttribute('count', accessorCount)
      .setAttribute('stride', accessorStride)

    for (const param of params) {
      xml.openNode('param')

      if (param.name !== '') {
        xml.setAttribute('name', param.name)
      }

      xml.setAttribute('type', param.type).closeNode()
    }

    xml.closeNode()
    xml.closeNode()
    xml.closeNode()
  }

  const parseSampler = () => {
    const { value: samplerId } = parser.next()
    console.log('samplerId', samplerId)
    xml.openNode('sampler').setAttribute('id', samplerId)

    const { value: inputCount } = parser.next(UINT16)
    console.log('inputCount', inputCount)
    for (let i = 0; i < inputCount; i++) {
      console.log('input number', i)

      // Same binary layout as the inputs of the geometries, but there is no
      // offset nor set in sampler inputs.
      const { value: offset } = parser.next(UINT32)
      console.log('offset', offset)
      assert.equal(offset, 0)

      const { value: semantic } = parser.next()
      console.log('semantic', semantic)

      const { value: semanticId } = parser.next(UINT32)
      console.log('semanticId', semanticId)
      assert.equal(semantic, SEMANTICS[semanticId])

      const { value: source } = parser.next()
      console.log('source', source)

      const { value: inputSet } = parser.next(UINT16)
      console.log('inputSet', inputSet)
      assert.equal(inputSet, 0)

      const { value: inputPadding } = parser.next(UINT16)
      console.log('inputPadding', inputPadding)
      assert.equal(inputPadding, 0)

      xml
        .openNode('input')
        .setAttribute('semantic', semantic)
        .setAttribute('source', source)
        .closeNode()
    }

    xml.closeNode()
  }

  xml.openNode('library_animations')

  console.log('animationsCount', animationsCount)
  for (let animation = 0; animation < animationsCount; animation++) {
    console.log('animation number', animation)

    const { value: animationId } = parser.next()
    console.log('animationId', animationId)
    xml.openNode('animation').setAttribute('id', animationId)

    const { value: sourcesCount } = parser.next(UINT16)
    xml.addComment(sourcesCount + ' (sourcesCount)')
    console.log('sourcesCount', sourcesCount)

    const { value: samplersCount } = parser.next(UINT16)
    xml.addComment(samplersCount + ' (samplersCount)')
    console.log('samplersCount', samplersCount)

    const { value: channelsCount } = parser.next(UINT16)
    xml.addComment(channelsCount + ' (channelsCount)')
    console.log('channelsCount', channelsCount)

    for (let source = 0; source < sourcesCount; source++) {
      parseSource()
    }

    for (let sampler = 0; sampler < samplersCount; sampler++) {
      parseSampler()
    }

    for (let channel = 0; channel < channelsCount; channel++) {
      const { value: channelSource } = parser.next()
      const { value: channelTarget } = parser.next()
      console.log('channel', channelSource, channelTarget)
      xml
        .openNode('channel')
        .setAttribute('source', channelSource)
        .setAttribute('target', channelTarget)
        .closeNode()
    }

    xml.closeNode()
  }

  // Making sure we've exhausted all the data.
  const { value: isEnd } = parser.next(END)
  console.log('isEnd', isEnd)
  assert(isEnd, `Unexpected trailing data in ${animationsFile}.`)

  xml.closeNode()
}

const parseControllers = async (file, xml) => {
  const controllersFile = `${file}.dae.controllers`
  const parser = await defaultParser(controllersFile, UINT16)
  const { value: controllersCount } = parser.next()

  if (controllersCount === 0) {
    return
  }

  throw new Error(
    `Unsupported non-zero controllers count (${controllersCount}) in ${controllersFile}.`
  )
}

const parseImages = async (file, xml, colladaVersion) => {
  const imagesFile = `${file}.dae.images`
  const parser = await defaultParser(imagesFile, UINT16)
  const { value: imagesCount } = parser.next()

  if (imagesCount === 0) {
    return
  }

  xml.openNode('library_images')

  for (let image = 0; image < imagesCount; image++) {
    xml.openNode('image')

    const id = parser.next()
    xml.setAttribute('id', id.value)

    const name = parser.next()
    xml.setAttribute('name', name.value)

    const src = parser.next()
    // Replace image extension.
    const path = src.value.replace(/\.gnf$/, '.png')

    xml.openNode('init_from')
    if (colladaVersion === '1.4.1') {
      xml.setContent(path)
    } else {
      xml.openNode('ref').setContent(path).closeNode()
    }
    xml.closeNode()

    xml.closeNode()
  }

  xml.closeNode()
}

const parseMaterials = async (file, xml) => {
  const materialsFile = `${file}.dae.materials`
  const parser = await defaultParser(materialsFile, UINT16)
  const { value: materialsCount } = parser.next()

  if (materialsCount === 0) {
    return
  }

  let id
  let name
  let url

  xml.openNode('library_materials')

  console.log('materialsCount', materialsCount)
  for (let material = 0; material < materialsCount; material++) {
    xml.openNode('material')

    id = parser.next()
    xml.setAttribute('id', id.value)

    name = parser.next()
    xml.setAttribute('name', name.value)

    xml.openNode('instance_effect')

    url = parser.next()
    xml.setAttribute('url', url.value)

    xml.closeNode()
    xml.closeNode()
  }

  xml.closeNode()
}

const parseEffects = async (file, xml, colladaVersion) => {
  const effectsFile = `${file}.dae.effects`
  const parser = await defaultParser(effectsFile, UINT16)
  const { value: effectsCount } = parser.next()

  if (effectsCount === 0) {
    return
  }

  const PARAM_TYPES = {
    0: 'float',
    2: 'float3',
    3: 'float4',
    19: 'float4x4',
    21: 'surface',
    23: 'sampler2D',
  }

  const SHADERS = ['phong', 'blinn', 'lambert']

  const parseNewparams = (newparamsCount) => {
    const newparams = []
    for (let newparam = 0; newparam < newparamsCount; newparam++) {
      const { value: sid } = parser.next()
      console.log('sid', sid)

      const { value: semantic } = parser.next()
      console.log('semantic', semantic)

      const { value: typeId } = parser.next(UINT32)
      console.log('typeId', typeId)
      const type = PARAM_TYPES[typeId]
      assert.notEqual(type, undefined, `Unknown param type ${typeId}`)

      const { value: floatCount } = parser.next(UINT32)
      console.log('floatCount', floatCount)

      const values = []
      for (let i = 0; i < floatCount; i++) {
        const { value: float } = parser.next(FLOAT)
        values.push(float)
      }

      let image = null
      let format = null
      const { value: surfaceMarker } = parser.next(UINT8)
      console.log('surfaceMarker', surfaceMarker)
      assert.equal(surfaceMarker, type === 'surface' ? 1 : 0)
      if (surfaceMarker === 1) {
        image = parser.next().value
        console.log('image', image)

        format = parser.next().value
        console.log('format', format)
      }

      let surface = null
      const wraps = []
      const { value: samplerMarker } = parser.next(UINT8)
      console.log('samplerMarker', samplerMarker)
      assert.equal(samplerMarker, type === 'sampler2D' ? 1 : 0)
      if (samplerMarker === 1) {
        surface = parser.next().value
        console.log('surface', surface)

        for (let i = 0; i < 2; i++) {
          const { value: wrap } = parser.next()
          console.log('wrap', wrap)
          wraps.push(wrap)
        }

        // These are minfilter, magfilter and mipfilter. They are never set in
        // this dataset and NONE is the default value in Collada 1.4.1.
        for (let i = 0; i < 3; i++) {
          const { value: filter } = parser.next()
          console.log('filter', filter)
          assert.equal(filter, 'NONE')
        }
      }

      newparams.push({
        sid,
        semantic,
        type,
        values,
        image,
        format,
        surface,
        wraps,
      })
    }

    return newparams
  }

  const writeNewparams = (newparams) => {
    for (const newparam of newparams) {
      // There is no surface in Collada 1.5, the samplers use the image directly.
      if (newparam.type === 'surface' && colladaVersion !== '1.4.1') {
        continue
      }

      xml.openNode('newparam').setAttribute('sid', newparam.sid)

      if (newparam.semantic !== '') {
        xml.openNode('semantic').setContent(newparam.semantic).closeNode()
      }

      xml.openNode(newparam.type)
      if (newparam.type === 'surface') {
        xml
          .setAttribute('type', '2D')

          .openNode('init_from')
          .setContent(newparam.image)
          .closeNode()

          .openNode('format')
          .setContent(newparam.format)
          .closeNode()
      } else if (newparam.type === 'sampler2D') {
        const surface = newparams.find(
          ({ type, sid }) => type === 'surface' && sid === newparam.surface
        )
        assert(surface, `Surface ${newparam.surface} not found`)

        if (colladaVersion === '1.4.1') {
          xml.openNode('source').setContent(newparam.surface).closeNode()
        } else {
          xml
            .openNode('instance_image')
            .setAttribute('url', `#${surface.image}`)
            .closeNode()
        }

        const [wrapS, wrapT] = newparam.wraps
        xml
          .openNode('wrap_s')
          .setContent(wrapS)
          .closeNode()

          .openNode('wrap_t')
          .setContent(wrapT)
          .closeNode()
      } else {
        xml.setContent(newparam.values.join(' '))
      }
      xml.closeNode()

      xml.closeNode()
    }
  }

  const parseColorOrTexture = () => {
    const { value: colorMarker } = parser.next(UINT8)
    console.log('colorMarker', colorMarker)
    assert(colorMarker === 0 || colorMarker === 1)

    const color = []
    for (let i = 0; i < 4; i++) {
      const { value: float } = parser.next(FLOAT)
      color.push(float)
    }

    const { value: texture } = parser.next()
    console.log('texture', texture)

    const { value: texcoord } = parser.next()
    console.log('texcoord', texcoord)

    return {
      isColor: colorMarker === 1,
      color,
      texture,
      texcoord,
    }
  }

  const parseProfileCommon = () => {
    xml.openNode('profile_COMMON')

    const { value: newparamsCount } = parser.next(UINT16)
    xml.addComment(newparamsCount + ' (newparamsCount)')
    console.log('newparamsCount', newparamsCount)
    writeNewparams(parseNewparams(newparamsCount))

    const { value: techniqueMarker } = parser.next(UINT8)
    console.log('techniqueMarker', techniqueMarker)
    assert.equal(techniqueMarker, 1)

    const { value: techniqueSid } = parser.next()
    console.log('techniqueSid', techniqueSid)
    xml.openNode('technique').setAttribute('sid', techniqueSid)

    for (const shader of SHADERS) {
      const { value: shaderMarker } = parser.next(UINT8)
      console.log(shader, shaderMarker)
      assert(shaderMarker === 0 || shaderMarker === 1)

      if (shaderMarker === 0) {
        continue
      }

      // The marker between phong and lambert is always 0 in this dataset.
      assert.notEqual(shader, 'blinn', 'blinn is not supported')

      xml.openNode(shader)
      for (const tag of ['emission', 'ambient', 'diffuse', 'specular']) {
        console.log('tag', tag)
        const { isColor, color, texture, texcoord } = parseColorOrTexture()

        // There is no specular in lambert, but it is still present and empty.
        if (shader === 'lambert' && tag === 'specular') {
          assert(isColor && color.every((float) => float === 0))
          continue
        }

        xml.openNode(tag)
        if (isColor) {
          xml.openNode('color').setContent(color.join(' ')).closeNode()
        } else {
          xml
            .openNode('texture')
            .setAttribute('texture', texture)
            .setAttribute('texcoord', texcoord)
            .closeNode()
        }
        xml.closeNode()
      }

      if (shader === 'phong') {
        const { value: shininess } = parser.next(FLOAT)
        console.log('shininess', shininess)
        xml
          .openNode('shininess')
          .openNode('float')
          .setContent(shininess)
          .closeNode()
          .closeNode()
      }
      xml.closeNode()

      const { value: magic } = parser.next(UINT8)
      console.log('magic', magic)
      assert.equal(magic, 0)

      // The list of texcoords has no Collada equivalent.
      const { value: texcoordsCount } = parser.next(UINT16)
      console.log('texcoordsCount', texcoordsCount)
      for (let i = 0; i < texcoordsCount; i++) {
        const { value: texcoord } = parser.next()
        console.log('texcoord', texcoord)
      }
    }

    xml.closeNode()
    xml.closeNode()
  }

  // Most viewers ignore profile_CG, so we add a basic material with the texture.
  // This is not in the binary files.
  const writeFallbackProfile = (newparams, isTransparent) => {
    const samplers = newparams.filter(({ type }) => type === 'sampler2D')
    // All known Cg effects have exactly one texture.
    assert.equal(samplers.length, 1)

    xml.openNode('profile_COMMON')
    xml.addComment('Fallback for profile_CG')

    writeNewparams(
      newparams.filter(({ type }) => type === 'surface' || type === 'sampler2D')
    )

    xml.openNode('technique').setAttribute('sid', 'common').openNode('lambert')

    const tags = isTransparent ? ['diffuse', 'transparent'] : ['diffuse']
    for (const tag of tags) {
      xml.openNode(tag)

      if (tag === 'transparent') {
        // Use the alpha channel of the texture.
        xml.setAttribute('opaque', 'A_ONE')
      }

      xml
        .openNode('texture')
        .setAttribute('texture', samplers[0].sid)
        // The visual scenes always bind the texture coordinates to this name.
        .setAttribute('texcoord', 'TEXCOORD0')
        .closeNode()

      xml.closeNode()
    }

    xml.closeNode()
    xml.closeNode()
    xml.closeNode()
  }

  const parseProfileCg = () => {
    xml.openNode('profile_CG')

    const { value: includesCount } = parser.next(UINT16)
    xml.addComment(includesCount + ' (includesCount)')
    console.log('includesCount', includesCount)

    const { value: newparamsCount } = parser.next(UINT16)
    xml.addComment(newparamsCount + ' (newparamsCount)')
    console.log('newparamsCount', newparamsCount)

    for (let include = 0; include < includesCount; include++) {
      const { value: includeSid } = parser.next()
      const { value: includeUrl } = parser.next()
      console.log('include', includeSid, includeUrl)
      xml
        .openNode('include')
        .setAttribute('sid', includeSid)
        .setAttribute('url', includeUrl)
        .closeNode()
    }

    const newparams = parseNewparams(newparamsCount)
    writeNewparams(newparams)

    const { value: techniqueMarker } = parser.next(UINT8)
    console.log('techniqueMarker', techniqueMarker)
    assert.equal(techniqueMarker, 1)

    const { value: techniqueSid } = parser.next()
    console.log('techniqueSid', techniqueSid)
    xml.openNode('technique').setAttribute('sid', techniqueSid)

    const { value: passesCount } = parser.next(UINT16)
    xml.addComment(passesCount + ' (passesCount)')
    console.log('passesCount', passesCount)

    let isTransparent = false
    for (let pass = 0; pass < passesCount; pass++) {
      const { value: passSid } = parser.next()
      console.log('passSid', passSid)
      xml.openNode('pass').setAttribute('sid', passSid)

      const { value: shadersCount } = parser.next(UINT16)
      console.log('shadersCount', shadersCount)

      const shaders = []
      for (let shader = 0; shader < shadersCount; shader++) {
        const { value: stage } = parser.next()
        console.log('stage', stage)

        const { value: target } = parser.next()
        console.log('target', target)

        const { value: bindCount } = parser.next(UINT16)
        console.log('bindCount', bindCount)

        const binds = []
        for (let i = 0; i < bindCount; i++) {
          const { value: symbol } = parser.next()
          console.log('symbol', symbol)

          const { value: paramMarker } = parser.next(UINT8)
          console.log('paramMarker', paramMarker)
          assert.equal(paramMarker, 1)

          // Probably optional attributes, always omitted in this dataset.
          for (let j = 0; j < 4; j++) {
            const { value: magic } = parser.next()
            console.log('magic', magic)
            assert.equal(magic, '')
          }

          const { value: ref } = parser.next()
          console.log('ref', ref)

          binds.push({
            symbol,
            ref,
          })
        }

        const { value: sourcesMarker } = parser.next(UINT8)
        console.log('sourcesMarker', sourcesMarker)
        assert.equal(sourcesMarker, 1)

        const { value: include } = parser.next()
        console.log('include', include)

        const { value: entry } = parser.next()
        console.log('entry', entry)

        shaders.push({
          stage,
          target,
          binds,
          include,
          entry,
        })
      }

      // The blending is read after the shaders in binary order.
      // Collada expects states before program in XML.
      const { value: blendMarker } = parser.next(UINT8)
      console.log('blendMarker', blendMarker)
      assert(blendMarker === 0 || blendMarker === 1)
      if (blendMarker === 1) {
        const { value: src } = parser.next()
        const { value: dest } = parser.next()
        console.log('blend', src, dest)
        isTransparent = src === 'SRC_ALPHA' && dest === 'ONE_MINUS_SRC_ALPHA'

        // There is no states nor program in Collada 1.4.1.
        if (colladaVersion !== '1.4.1') {
          xml.openNode('states')
        }

        xml
          .openNode('blend_func')

          .openNode('src')
          .setAttribute('value', src)
          .closeNode()

          .openNode('dest')
          .setAttribute('value', dest)
          .closeNode()

          .closeNode()

        if (colladaVersion !== '1.4.1') {
          xml.closeNode()
        }
      }

      if (colladaVersion !== '1.4.1') {
        xml.openNode('program')
      }

      for (const shader of shaders) {
        xml.openNode('shader').setAttribute('stage', shader.stage)

        if (colladaVersion === '1.4.1') {
          xml
            .openNode('compiler_target')
            .setContent(shader.target)
            .closeNode()

            .openNode('name')
            .setAttribute('source', shader.include)
            .setContent(shader.entry)
            .closeNode()
        } else {
          xml
            .openNode('sources')
            .setAttribute('entry', shader.entry)
            .openNode('import')
            .setAttribute('ref', shader.include)
            .closeNode()
            .closeNode()

            .openNode('compiler')
            .setAttribute('platform', 'PC')
            .setAttribute('target', shader.target)
            .closeNode()
        }

        for (const bind of shader.binds) {
          xml
            .openNode(colladaVersion === '1.4.1' ? 'bind' : 'bind_uniform')
            .setAttribute('symbol', bind.symbol)
            .openNode('param')
            .setAttribute('ref', bind.ref)
            .closeNode()
            .closeNode()
        }

        xml.closeNode()
      }

      if (colladaVersion !== '1.4.1') {
        xml.closeNode()
      }

      xml.closeNode()
    }

    xml.closeNode()
    xml.closeNode()

    writeFallbackProfile(newparams, isTransparent)
  }

  xml.openNode('library_effects')

  console.log('effectsCount', effectsCount)
  for (let effect = 0; effect < effectsCount; effect++) {
    console.log('effect number', effect)

    const { value: effectId } = parser.next()
    console.log('effectId', effectId)
    xml.openNode('effect').setAttribute('id', effectId)

    // Probably the name, always omitted in this dataset.
    const { value: effectName } = parser.next()
    console.log('effectName', effectName)
    assert.equal(effectName, '')

    const { value: profileCommonCount } = parser.next(UINT16)
    console.log('profileCommonCount', profileCommonCount)

    const { value: profileCgCount } = parser.next(UINT16)
    console.log('profileCgCount', profileCgCount)

    // All known effects have exactly one profile.
    assert.equal(profileCommonCount + profileCgCount, 1)

    if (profileCommonCount === 1) {
      parseProfileCommon()
    } else {
      parseProfileCg()
    }

    xml.closeNode()
  }

  // Making sure we've exhausted all the data.
  const { value: isEnd } = parser.next(END)
  console.log('isEnd', isEnd)
  assert(isEnd, `Unexpected trailing data in ${effectsFile}.`)

  xml.closeNode()
}

const parseGeometries = async (file, xml) => {
  const geometriesFile = `${file}.dae.geometries`
  const parser = await defaultParser(geometriesFile, UINT16)
  const { value: meshesCount } = parser.next()

  if (meshesCount === 0) {
    return
  }

  const SEMANTICS = [
    'COLOR',
    'CONTINUITY',
    'IMAGE',
    'INPUT',
    'IN_TANGENT',
    'INTERPOLATION',
    'INV_BIND_MATRIX',
    'JOINT',
    'LINEAR_STEPS',
    'MORPH_TARGET',
    'MORPH_WEIGHT',
    'NORMAL',
    'OUTPUT',
    'OUT_TANGENT',
    'POSITION',
    'TANGENT',
    'TEXBINORMAL',
    'TEXCOORD',
    'TEXTANGENT',
    'UV',
    'VERTEX',
  ]

  const isOmittedToken = (value) => value === ''

  const asOptionalAttribute = (value, fieldName) => {
    if (isOmittedToken(value)) {
      return null
    }

    // Collada sid/semantic are string attributes.
    assert.equal(
      typeof value,
      'string',
      `${fieldName} must be a string when present`
    )
    return value
  }

  const asOptionalContent = (value) => (isOmittedToken(value) ? null : value)

  xml.openNode('library_geometries')

  xml.addComment(meshesCount + ' (meshesCount)')
  console.log('meshesCount', meshesCount)
  for (let mesh = 0; mesh < meshesCount; mesh++) {
    console.log('mesh number', mesh)

    const { value: geometryId } = parser.next()
    const { value: geometryName } = parser.next()
    xml
      .openNode('geometry')
      .setAttribute('id', geometryId)
      .setAttribute('name', geometryName)

    const { value: sourcesMarker } = parser.next(UINT8)
    console.log('sourcesMarker', sourcesMarker)
    assert.equal(sourcesMarker, 1)

    const { value: sourcesCount } = parser.next(UINT16)
    xml.openNode('mesh').addComment(sourcesCount + ' (sourcesCount)')
    console.log('sourcesCount', sourcesCount)
    for (let sourceContent = 0; sourceContent < sourcesCount; sourceContent++) {
      const { value: sourceId } = parser.next()
      const { value: sourceNameToken } = parser.next()
      const sourceName = asOptionalAttribute(sourceNameToken, 'sourceName')
      xml.openNode('source').setAttribute('id', sourceId)

      if (sourceName !== null) {
        xml.setAttribute('name', sourceName)
      }

      const { value: sourceRecordCount } = parser.next(UINT16)
      xml.addComment(sourceRecordCount + ' (sourceRecordCount)')
      console.log('sourceRecordCount', sourceRecordCount)
      assert.equal(sourceRecordCount, 1)

      const { value: accessorRecordMarker } = parser.next(UINT16)
      xml.addComment(accessorRecordMarker + ' (accessorRecordMarker)')
      console.log('accessorRecordMarker', accessorRecordMarker)
      assert.equal(accessorRecordMarker, 257)

      const { value: stride0 } = parser.next(UINT16)
      xml.addComment(stride0 + ' (stride)')
      console.log('stride0', stride0 + ' (stride)')
      assert(stride0 === 2 || stride0 === 3)

      const { value: accessorSource } = parser.next()
      console.log('accessorSource', accessorSource)

      const { value: accessorCount } = parser.next(UINT32)
      console.log('count', accessorCount)

      const { value: accessorStride } = parser.next(UINT32)
      console.log('stride', accessorStride)
      assert.equal(stride0, accessorStride)

      const params = []
      for (let i = 0; i < accessorStride; i++) {
        const { value: paramName } = parser.next()
        console.log('name', paramName)

        const { value: paramSidToken } = parser.next()
        xml.addComment(paramSidToken + ' (paramSid)')
        console.log('paramSid', paramSidToken)
        const paramSid = asOptionalAttribute(paramSidToken, 'paramSid')

        const { value: paramType } = parser.next()
        console.log('type', paramType)

        // In <accessor>/<param>, these optional fields are sid, semantic and
        // xs:string content. They are omitted in this dataset and encoded as ''.
        const { value: paramSemanticToken } = parser.next()
        xml.addComment(paramSemanticToken + ' (paramSemantic)')
        console.log('paramSemantic', paramSemanticToken)
        const paramSemantic = asOptionalAttribute(
          paramSemanticToken,
          'paramSemantic'
        )

        const { value: paramValueToken } = parser.next()
        xml.addComment(paramValueToken + ' (paramValue)')
        console.log('paramValue', paramValueToken)
        const paramValue = asOptionalContent(paramValueToken)

        params.push({
          name: paramName,
          type: paramType,
          sid: paramSid,
          semantic: paramSemantic,
          value: paramValue,
        })
      }

      const { value: floatArrayRecordMarker } = parser.next(UINT16)
      console.log('floatArrayRecordMarker', floatArrayRecordMarker)
      assert.equal(floatArrayRecordMarker, 256)

      const { value: floatCount } = parser.next(UINT32)
      const { value: floatArrayId } = parser.next()

      // The accessor metadata is read before the payload in binary order.
      // Collada expects float_array before technique_common in XML.
      assert.equal(floatCount, accessorCount * accessorStride)

      const floatValues = []
      for (let i = 0; i < floatCount; i++) {
        const { value: float } = parser.next(FLOAT)
        floatValues.push(float)
      }

      xml
        .openNode('float_array')
        .addComment(floatArrayRecordMarker + ' (floatArrayRecordMarker)')
        .setAttribute('count', floatCount)
        .setAttribute('id', floatArrayId)
        .setContent(floatValues.join(' '))
        .closeNode()

      xml.openNode('technique_common')

      xml
        .openNode('accessor')
        .setAttribute('source', accessorSource)
        .setAttribute('count', accessorCount)
        .setAttribute('stride', accessorStride)

      for (const param of params) {
        if (param.sid !== null) {
          xml.setAttribute('sid', param.sid)
        }

        if (param.semantic !== null) {
          xml.setAttribute('semantic', param.semantic)
        }

        xml
          .openNode('param')
          .setAttribute('name', param.name)
          .setAttribute('type', param.type)

        if (param.value !== null) {
          xml.setContent(param.value)
        }

        xml.closeNode()
      }

      xml.closeNode()
      xml.closeNode()
      xml.closeNode()
    }

    // This value is a primitive-set count (often 1, sometimes greater).
    const { value: primitiveSetCount } = parser.next(UINT16)
    xml.addComment(primitiveSetCount + ' (primitiveSetCount)')
    console.log('primitiveSetCount', primitiveSetCount)
    assert(primitiveSetCount >= 1)

    const primitiveSets = []
    for (
      let primitiveSet = 0;
      primitiveSet < primitiveSetCount;
      primitiveSet++
    ) {
      const { value: inputCount } = parser.next(UINT16)
      console.log('inputCount', inputCount)
      assert(inputCount >= 1)

      const { value: material } = parser.next()
      console.log('material', material)

      const { value: trianglesCount } = parser.next(UINT16)
      console.log('trianglesCount', trianglesCount)

      const { value: primitiveRecordPadding } = parser.next(UINT16)
      console.log('primitiveRecordPadding', primitiveRecordPadding)
      assert.equal(
        primitiveRecordPadding,
        0,
        'primitiveRecordPadding should be 0 (no Collada equivalent)'
      )

      const { value: indexCount } = parser.next(UINT32)
      console.log('indexCount', indexCount)
      assert.equal(indexCount, trianglesCount * inputCount * 3)

      const indices = []
      for (let i = 0; i < indexCount; i++) {
        const { value: index } = parser.next(UINT16)
        indices.push(index)
      }

      const inputs = []
      for (let i = 0; i < inputCount; i++) {
        console.log('input number', i)

        const { value: offset } = parser.next(UINT32)
        console.log('offset', offset)
        assert(offset >= 0)

        const { value: semantic } = parser.next()
        console.log('semantic', semantic)

        const { value: semanticId } = parser.next(UINT32)
        console.log('semanticId', semanticId)

        console.log(
          'semantic index',
          SEMANTICS.findIndex((s) => semantic.startsWith(s))
        )

        assert.equal(
          semanticId,
          // @todo Use === instead of startsWith when debug is off.
          SEMANTICS.findIndex((s) => semantic.startsWith(s))
        )

        const { value: source } = parser.next()
        console.log('source', source)

        const { value: inputSet } = parser.next(UINT16)
        console.log('inputSet', inputSet)

        const { value: inputPadding } = parser.next(UINT16)
        console.log('inputPadding', inputPadding)
        assert.equal(
          inputPadding,
          0,
          'inputPadding should be 0 (shared-input binary padding)'
        )

        inputs.push({
          offset,
          semantic,
          source,
          set: inputSet,
        })
      }

      primitiveSets.push({
        material,
        trianglesCount,
        indices,
        inputs,
      })
    }

    const { value: verticesSetCount } = parser.next(UINT16)
    xml.addComment(verticesSetCount + ' (verticesSetCount)')
    console.log('verticesSetCount', verticesSetCount)
    // All known files use exactly one vertices block per mesh.
    assert.equal(verticesSetCount, 1)

    for (let verticesSet = 0; verticesSet < verticesSetCount; verticesSet++) {
      const { value: verticesInputCount } = parser.next(UINT16)
      console.log('verticesInputCount', verticesInputCount)
      assert(verticesInputCount >= 1)

      const { value: verticesId } = parser.next()
      console.log('id', verticesId)
      xml.openNode('vertices').setAttribute('id', verticesId)

      for (let i = 0; i < verticesInputCount; i++) {
        console.log('input number', i)

        const { value: vertexInputOffset } = parser.next(UINT32)
        console.log('vertexInputOffset', vertexInputOffset)
        // <vertices>/<input> is unshared in Collada, so offset is implicit.
        assert.equal(
          vertexInputOffset,
          0,
          'vertices/input offset is implicit and must remain 0'
        )

        const { value: vertexSemantic } = parser.next()
        console.log('semantic', vertexSemantic)

        const { value: semanticId } = parser.next(UINT32)
        console.log('semanticId', semanticId)

        console.log(
          'semantic index',
          SEMANTICS.findIndex((s) => vertexSemantic.startsWith(s))
        )

        assert.equal(
          semanticId,
          // @todo Use === instead of startsWith when debug is off.
          SEMANTICS.findIndex((s) => vertexSemantic.startsWith(s))
        )

        const { value: vertexSource } = parser.next()
        console.log('source', vertexSource)

        const { value: vertexInputSet } = parser.next(UINT16)
        console.log('vertexInputSet', vertexInputSet)
        // Same binary layout as shared input records, but always zero here.
        assert.equal(
          vertexInputSet,
          0,
          'vertices/input set is not part of unshared Collada input'
        )

        const { value: vertexInputPadding } = parser.next(UINT16)
        console.log('vertexInputPadding', vertexInputPadding)
        assert.equal(
          vertexInputPadding,
          0,
          'vertices/input padding should be 0'
        )

        xml
          .openNode('input')
          .setAttribute('semantic', vertexSemantic)
          .setAttribute('source', vertexSource)
          .closeNode()
      }

      xml.closeNode()
    }

    for (const primitiveSet of primitiveSets) {
      xml
        .openNode('triangles')
        .setAttribute('material', primitiveSet.material)
        .setAttribute('count', primitiveSet.trianglesCount)

      for (const input of primitiveSet.inputs) {
        xml
          .openNode('input')
          .setAttribute('offset', input.offset)
          .setAttribute('semantic', input.semantic)
          .setAttribute('source', input.source)

        // Keep TEXCOORD set slots explicit to preserve UV channel binding.
        if (input.set !== 0 || input.semantic.startsWith('TEXCOORD')) {
          xml.setAttribute('set', input.set)
        }

        xml.closeNode()
      }

      xml.openNode('p').setContent(primitiveSet.indices.join(' ')).closeNode()

      xml.closeNode()
    }

    xml.closeNode()
    xml.closeNode()
  }

  // Making sure we've exhausted all the data.
  const { value: isEnd } = parser.next(END)
  console.log('isEnd', isEnd)
  assert(isEnd, `Unexpected trailing data in ${geometriesFile}.`)

  xml.closeNode()
}

const parseVisualScenes = async (file, xml) => {
  const visualScenesFile = `${file}.dae.visual_scenes`
  const parser = await defaultParser(visualScenesFile, UINT16)
  const { value: visualScenesCount } = parser.next()

  if (visualScenesCount === 0) {
    return
  }

  const TRANSFORMS = ['matrix', 'rotate', 'translate', 'scale']

  const parseNode = () => {
    const { value: nodeId } = parser.next()
    console.log('node id', nodeId)

    const { value: nodeSid } = parser.next()
    console.log('nodeSid', nodeSid)
    // The sid is optional in Collada and always omitted in this dataset.
    assert.equal(nodeSid, '')

    const { value: nodeType } = parser.next()
    const { value: nodeName } = parser.next()

    const { value: transformsCount } = parser.next(UINT16)
    console.log('transformsCount', transformsCount)

    const { value: childrenCount } = parser.next(UINT16)
    console.log('childrenCount', childrenCount)

    // Probably the count of another type of instance.
    const { value: magic } = parser.next(UINT16)
    console.log('magic', magic)
    assert.equal(magic, 0)

    const { value: geometriesCount } = parser.next(UINT16)
    console.log('geometriesCount', geometriesCount)

    const transforms = []
    for (let transform = 0; transform < transformsCount; transform++) {
      const { value: transformId } = parser.next(UINT16)
      console.log('transformId', transformId)
      assert(transformId < TRANSFORMS.length)

      const { value: transformSid } = parser.next()
      console.log('transformSid', transformSid)

      const tag = TRANSFORMS[transformId]
      const values = []
      if (tag === 'matrix') {
        for (let i = 0; i < 16; i++) {
          const { value: float } = parser.next(FLOAT)
          // Column-major in the binary files, but row-major in Collada.
          values[(i % 4) * 4 + Math.floor(i / 4)] = float
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const { value: float } = parser.next(FLOAT)
          values.push(float)
        }

        const { value: vectorPadding } = parser.next(FLOAT)
        console.log('vectorPadding', vectorPadding)
        assert.equal(
          vectorPadding,
          0,
          'vectorPadding should be 0 (no Collada equivalent)'
        )

        if (tag === 'rotate') {
          const { value: angle } = parser.next(FLOAT)
          values.push(angle)
        }
      }

      transforms.push({
        tag,
        sid: transformSid,
        values,
      })
    }

    const children = []
    for (let child = 0; child < childrenCount; child++) {
      children.push(parseNode())
    }

    const geometries = []
    for (let geometry = 0; geometry < geometriesCount; geometry++) {
      const { value: url } = parser.next()
      console.log('url', url)

      // Probably the presence of bind_material and technique_common.
      const { value: bindMaterialMarker } = parser.next(UINT8)
      console.log('bindMaterialMarker', bindMaterialMarker)
      assert.equal(bindMaterialMarker, 1)

      const { value: techniqueMarker } = parser.next(UINT16)
      console.log('techniqueMarker', techniqueMarker)
      assert.equal(techniqueMarker, 1)

      const { value: materialsCount } = parser.next(UINT16)
      console.log('materialsCount', materialsCount)
      assert(materialsCount >= 1)

      const materials = []
      for (let material = 0; material < materialsCount; material++) {
        const { value: symbol } = parser.next()
        console.log('symbol', symbol)

        const { value: target } = parser.next()
        console.log('target', target)

        const { value: bindCount } = parser.next(UINT16)
        console.log('bindCount', bindCount)

        const { value: vertexInputCount } = parser.next(UINT16)
        console.log('vertexInputCount', vertexInputCount)

        const binds = []
        for (let i = 0; i < bindCount; i++) {
          const { value: bindSemantic } = parser.next()
          const { value: bindTarget } = parser.next()
          console.log('bind', bindSemantic, bindTarget)

          binds.push({
            semantic: bindSemantic,
            target: bindTarget,
          })
        }

        const vertexInputs = []
        for (let i = 0; i < vertexInputCount; i++) {
          const { value: semantic } = parser.next()
          const { value: inputSemantic } = parser.next()
          const { value: inputSet } = parser.next(UINT32)
          console.log('vertexInput', semantic, inputSemantic, inputSet)

          vertexInputs.push({
            semantic,
            inputSemantic,
            inputSet,
          })
        }

        materials.push({
          symbol,
          target,
          binds,
          vertexInputs,
        })
      }

      geometries.push({
        url,
        materials,
      })
    }

    return {
      id: nodeId,
      type: nodeType,
      name: nodeName,
      transforms,
      children,
      geometries,
    }
  }

  const writeNode = (node) => {
    xml
      .openNode('node')
      .setAttribute('id', node.id)
      .setAttribute('type', node.type)
      .setAttribute('name', node.name)

    for (const transform of node.transforms) {
      xml
        .openNode(transform.tag)
        .setAttribute('sid', transform.sid)
        .setContent(transform.values.join(' '))
        .closeNode()
    }

    // The child nodes are read before the geometries in binary order.
    // Collada expects instance_geometry before node in XML.
    for (const geometry of node.geometries) {
      xml.openNode('instance_geometry').setAttribute('url', geometry.url)
      xml.openNode('bind_material')
      xml.openNode('technique_common')

      for (const material of geometry.materials) {
        xml
          .openNode('instance_material')
          .setAttribute('symbol', material.symbol)
          .setAttribute('target', material.target)

        for (const bind of material.binds) {
          xml
            .openNode('bind')
            .setAttribute('semantic', bind.semantic)
            .setAttribute('target', bind.target)
            .closeNode()
        }

        for (const vertexInput of material.vertexInputs) {
          xml
            .openNode('bind_vertex_input')
            .setAttribute('semantic', vertexInput.semantic)
            .setAttribute('input_semantic', vertexInput.inputSemantic)
            .setAttribute('input_set', vertexInput.inputSet)
            .closeNode()
        }

        xml.closeNode()
      }

      xml.closeNode()
      xml.closeNode()
      xml.closeNode()
    }

    for (const child of node.children) {
      writeNode(child)
    }

    xml.closeNode()
  }

  xml.openNode('library_visual_scenes')

  console.log('visualScenesCount', visualScenesCount)
  assert.equal(visualScenesCount, 1)
  for (let scene = 0; scene < visualScenesCount; scene++) {
    const { value: sceneId } = parser.next()
    const { value: sceneName } = parser.next()
    xml
      .openNode('visual_scene')
      .setAttribute('id', sceneId)
      .setAttribute('name', sceneName)

    // These values are the same in all known files.
    for (const expected of [1, 256, 0, 1, 256, 0, 0]) {
      const { value: magic } = parser.next(UINT16)
      xml.addComment(magic)
      console.log('magic', magic)
      assert.equal(magic, expected)
    }

    const { value: nodesCount } = parser.next(UINT16)
    xml.addComment(nodesCount + ' (nodesCount)')
    console.log('nodesCount', nodesCount)
    assert(nodesCount >= 1)

    for (let i = 0; i < 2; i++) {
      const { value: magic } = parser.next(UINT16)
      xml.addComment(magic)
      console.log('magic', magic)
      assert.equal(magic, 0)
    }

    for (let node = 0; node < nodesCount; node++) {
      console.log('node number', node)
      writeNode(parseNode())
    }

    xml.closeNode()
  }

  // Making sure we've exhausted all the data.
  const { value: isEnd } = parser.next(END)
  console.log('isEnd', isEnd)
  assert(isEnd, `Unexpected trailing data in ${visualScenesFile}.`)

  xml.closeNode()
}

const parseScene = async (file, xml) => {
  const sceneFile = `${file}.dae.scene`
  const parser = await defaultParser(sceneFile, UINT8)
  const { value: scenesCount } = parser.next()

  if (scenesCount === 0) {
    return
  }

  xml.openNode('scene')

  assert.equal(scenesCount, 1)
  for (let scene = 0; scene < scenesCount; scene++) {
    const { value: url } = parser.next()
    xml.openNode('instance_visual_scene').setAttribute('url', url).closeNode()
  }

  xml.closeNode()
}
