Pod::Spec.new do |s|
  s.name           = 'GaiaAudioEngine'
  s.version        = '1.0.0'
  s.summary        = 'Native audio capture and voice-processing bridge for GAIA'
  s.description    = 'Provides native voice-communication capture with platform echo-control APIs.'
  s.license        = { :type => 'MIT' }
  s.author         = 'DarkmoorAI'
  s.homepage       = 'https://github.com/darkmoorltd-jpg/gaia-mobile'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/darkmoorltd-jpg/gaia-mobile.git', :tag => s.version.to_s }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
end
